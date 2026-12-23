from datetime import datetime, timedelta, timezone
import os
import re
import unicodedata
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    Appointment,
    Company,
    User,
    WhatsAppMessage,
    WEEKDAY_KEYS,
    _get_brazil_tz,
    _parse_hhmm,
)
from app.routers.auth import get_current_user
from app.routers.upload import save_media_bytes
from app.schemas import AppointmentCreate, AppointmentOut, AppointmentStatusUpdate
from app.services.ai_service import ai_service
from app.services.whatsapp_service import whatsapp_service

router = APIRouter(tags=["Agenda & Agendamentos"])

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")
VALID_APPOINTMENT_STATUSES = {"agendado", "confirmado", "em_atendimento", "concluido", "cancelado"}

DAY_PATTERNS = [
    (0, r"\bseg(?:unda(?:s)?(?:-feira)?)?\b"),
    (1, r"\bter(?:ca(?:s)?(?:-feira)?)?\b"),
    (2, r"\bqua(?:rta(?:s)?(?:-feira)?)?\b"),
    (3, r"\bqui(?:nta(?:s)?(?:-feira)?)?\b"),
    (4, r"\bsex(?:ta(?:s)?(?:-feira)?)?\b"),
    (5, r"\bsab(?:ado(?:s)?)?\b"),
    (6, r"\bdom(?:ingo(?:s)?)?\b"),
]
DAY_TOKEN_TO_IDX = {
    "seg": 0,
    "ter": 1,
    "qua": 2,
    "qui": 3,
    "sex": 4,
    "sab": 5,
    "dom": 6,
}


def _strip_accents(text: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFD", str(text or "")) if unicodedata.category(ch) != "Mn"
    ).lower()


def _parse_professional_schedule(note: str) -> dict:
    """
    Extrai dias da semana e faixa horária de textos naturais em PT-BR como:
    - 'Sextas e sábados das 09:00 às 17:00'
    - 'Segundas e quartas, das 8h às 12h'
    - 'Terças e quintas das 13:00 às 18:00'
    - 'Seg a Sex • 08h às 17h'
    """
    norm = _strip_accents(note)
    if not norm.strip():
        return {"days": None, "start_min": None, "end_min": None}

    days: set[int] = set()
    if "todos os dias" in norm or "diariamente" in norm:
        days = {0, 1, 2, 3, 4, 5, 6}
    else:
        # 1. Intervalos do tipo "seg a sex", "segunda a sexta", "seg-sab", "seg ate qui"
        range_re = re.compile(
            r"\b(seg|ter|qua|qui|sex|sab|dom)[a-z-]*\s*(?:a|ate|-|–)\s*(seg|ter|qua|qui|sex|sab|dom)[a-z-]*\b"
        )
        for m in range_re.finditer(norm):
            d1 = DAY_TOKEN_TO_IDX[m.group(1)]
            d2 = DAY_TOKEN_TO_IDX[m.group(2)]
            cur = d1
            while True:
                days.add(cur)
                if cur == d2:
                    break
                cur = (cur + 1) % 7

        # 2. Dias individuais ("sextas e sabados", "tercas e quintas", etc.)
        for idx, pat in DAY_PATTERNS:
            if re.search(pat, norm):
                days.add(idx)

    # Faixa de horário: "09:00 as 17:00", "8h as 12h", "13h30 - 18h", "8:00-12:00"
    start_min = None
    end_min = None
    time_range_re = re.compile(
        r"(\d{1,2})\s*(?:[:h]\s*(\d{2})|h)\s*(?:as|a|ate|-|–)\s*(?:as\s*)?(\d{1,2})\s*(?:[:h]\s*(\d{2})|h)?",
        re.IGNORECASE,
    )
    tm = time_range_re.search(norm)
    if tm:
        h1, m1 = int(tm.group(1)), int(tm.group(2) or 0)
        h2, m2 = int(tm.group(3)), int(tm.group(4) or 0)
        if 0 <= h1 <= 23 and 0 <= m1 <= 59 and 0 <= h2 <= 23 and 0 <= m2 <= 59:
            start_min = h1 * 60 + m1
            end_min = h2 * 60 + m2

    return {
        "days": days if days else None,
        "start_min": start_min,
        "end_min": end_min,
    }


def _find_team_member(company: Company, professional_name: str) -> Optional[dict]:
    prof_norm = _strip_accents(professional_name).strip()
    if not prof_norm:
        return None
    for m in getattr(company, "team_members", None) or []:
        if not isinstance(m, dict):
            continue
        m_name = _strip_accents(m.get("name") or "").strip()
        if m_name and (m_name == prof_norm or prof_norm in m_name or m_name in prof_norm):
            return m
    return None


def _format_hhmm(total_minutes: int) -> str:
    h = (total_minutes // 60) % 24
    m = total_minutes % 60
    return f"{h:02d}:{m:02d}"


def _build_day_slots(company: Company, date_str: str, professional_name: str = "") -> tuple[list[str], bool, str]:
    """
    Gera todos os horários possíveis de um dia (YYYY-MM-DD) respeitando:
    - O expediente específico do profissional selecionado (se cadastrado em `schedule_note`);
    - A grade semanal `auto_hours_schedule` da empresa (se `auto_hours_enabled=True`);
    - Ou padrão comercial (Seg–Sex 08:00–18:00, Sáb 08:00–12:00, Dom fechado).
    Retorna (lista_de_horarios, is_closed_day, schedule_reason).
    """
    try:
        target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Data inválida. Use o formato YYYY-MM-DD.",
        )

    weekday_idx = target_date.weekday()
    day_key = WEEKDAY_KEYS[weekday_idx]
    slot_step = max(10, min(180, int(getattr(company, "booking_slot_minutes", 30) or 30)))

    # 1. Se um profissional específico foi escolhido e tem expediente cadastrado, respeita o expediente dele!
    member = _find_team_member(company, professional_name) if professional_name else None
    if member and (member.get("schedule_note") or "").strip():
        note = str(member.get("schedule_note")).strip()
        parsed = _parse_professional_schedule(note)
        if parsed["days"] is not None and weekday_idx not in parsed["days"]:
            return [], True, f"{member.get('name')} não atende nesta data ({note})."
        if parsed["start_min"] is not None and parsed["end_min"] is not None:
            start_min, end_min = parsed["start_min"], parsed["end_min"]
            if end_min <= start_min:
                return [], True, f"{member.get('name')} sem horários disponíveis nesta data."
            slots: list[str] = []
            cur = start_min
            while cur + slot_step <= end_min:
                slots.append(_format_hhmm(cur))
                cur += slot_step
            return slots, False, ""

    # 2. Caso contrário, usa a grade semanal da clínica (ou padrão comercial)
    schedule = company.auto_hours_schedule or {}
    if getattr(company, "auto_hours_enabled", False) and isinstance(schedule, dict) and day_key in schedule:
        cfg = schedule[day_key] or {}
        if not cfg.get("enabled", False):
            return [], True, "A clínica não atende neste dia da semana."
        start_min = _parse_hhmm(cfg.get("open"))
        end_min = _parse_hhmm(cfg.get("close"))
        if start_min is None or end_min is None:
            return [], True, "A clínica não atende neste dia da semana."
    else:
        if day_key == "sun":
            return [], True, "A clínica não atende aos domingos."
        if day_key == "sat":
            start_min, end_min = 8 * 60, 12 * 60
        else:
            start_min, end_min = 8 * 60, 18 * 60

    if end_min <= start_min:
        return [], True, "Sem horários disponíveis nesta data."

    slots = []
    cur = start_min
    while cur + slot_step <= end_min:
        slots.append(_format_hhmm(cur))
        cur += slot_step
    return slots, False, ""


async def _find_booked_times(
    db: AsyncSession,
    company_id: int,
    date_str: str,
    professional_name: str = "",
) -> set[str]:
    query = select(Appointment).where(
        Appointment.company_id == company_id,
        Appointment.appointment_date == date_str,
        Appointment.status != "cancelado",
    )
    res = await db.execute(query)
    rows = res.scalars().all()
    prof_norm = (professional_name or "").strip().lower()
    booked: set[str] = set()
    for row in rows:
        row_prof = (row.professional_name or "").strip().lower()
        # Se ambos informam profissional diferente, eles podem atender em paralelo;
        # caso contrário (ou mesmo profissional), bloqueia o horário!
        if prof_norm and row_prof and prof_norm != row_prof:
            continue
        booked.add(row.appointment_time)
    return booked


async def build_upcoming_schedule_context(db: AsyncSession, company: Company, days: int = 5) -> str:
    """Resumo compacto dos próximos dias (horários já ocupados) para a IA nunca marcar em cima."""
    tz = _get_brazil_tz(getattr(company, "auto_hours_timezone", "America/Cuiaba"))
    today_local = datetime.now(timezone.utc).astimezone(tz).date()
    date_list = [(today_local + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(days)]

    res = await db.execute(
        select(Appointment)
        .where(
            Appointment.company_id == company.id,
            Appointment.appointment_date.in_(date_list),
            Appointment.status != "cancelado",
        )
        .order_by(asc(Appointment.appointment_date), asc(Appointment.appointment_time))
    )
    appts = res.scalars().all()

    by_date: dict[str, list[Appointment]] = {d: [] for d in date_list}
    for a in appts:
        by_date.setdefault(a.appointment_date, []).append(a)

    day_names = ("Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom")
    lines = [
        f"DATA DE HOJE (referência para agendamentos): {today_local.strftime('%Y-%m-%d')} ({day_names[today_local.weekday()]})"
    ]
    for d in date_list:
        dt = datetime.strptime(d, "%Y-%m-%d").date()
        all_slots, is_closed, _ = _build_day_slots(company, d)
        if is_closed:
            lines.append(f"- {d} ({day_names[dt.weekday()]}): FECHADO")
            continue
        booked_items = by_date.get(d, [])
        booked_set = {b.appointment_time for b in booked_items}
        free_slots = [s for s in all_slots if s not in booked_set]
        sample_free = ", ".join(free_slots[:8]) + ("..." if len(free_slots) > 8 else "")
        booked_txt = ", ".join(
            f"{b.appointment_time}" + (f" ({b.professional_name})" if b.professional_name else "")
            for b in booked_items
        )
        lines.append(
            f"- {d} ({day_names[dt.weekday()]}): "
            + (f"Livres: {sample_free or 'lotado'}" )
            + (f" | Já ocupados: {booked_txt}" if booked_txt else " | Agenda toda livre")
        )
    return "\n".join(lines)


@router.get("/companies/{slug}/appointments/slots")
async def get_available_slots(
    slug: str,
    date: str = Query(..., description="Data no formato YYYY-MM-DD"),
    professional: str = Query("", description="Nome opcional do profissional"),
    db: AsyncSession = Depends(get_db),
):
    """Lista os horários livres e ocupados de uma data específica para o agendamento online."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if not DATE_RE.match(date):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Data inválida (use YYYY-MM-DD).")

    all_slots, closed_day, schedule_reason = _build_day_slots(company, date, professional)
    if closed_day:
        return {
            "date": date,
            "closed_day": True,
            "schedule_reason": schedule_reason,
            "slot_minutes": company.booking_slot_minutes or 30,
            "available_slots": [],
            "booked_slots": [],
        }

    booked = await _find_booked_times(db, company.id, date, professional)

    # Se a data for hoje, remove horários que já passaram no fuso local
    tz = _get_brazil_tz(getattr(company, "auto_hours_timezone", "America/Cuiaba"))
    local_now = datetime.now(timezone.utc).astimezone(tz)
    today_str = local_now.strftime("%Y-%m-%d")
    now_mins = local_now.hour * 60 + local_now.minute

    available = []
    for slot in all_slots:
        if slot in booked:
            continue
        if date == today_str:
            slot_mins = _parse_hhmm(slot)
            if slot_mins is not None and slot_mins <= now_mins + 15:
                continue
        available.append(slot)

    return {
        "date": date,
        "closed_day": False,
        "schedule_reason": "",
        "slot_minutes": company.booking_slot_minutes or 30,
        "available_slots": available,
        "booked_slots": sorted(booked),
    }


async def _create_appointment_internal(
    db: AsyncSession,
    company: Company,
    payload: AppointmentCreate,
    enforce_subscription: bool = True,
    require_phone: bool = False,
) -> Appointment:
    if enforce_subscription and company.is_subscription_blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta clínica está temporariamente pausada para agendamentos online.",
        )

    patient_name = (payload.patient_name or "").strip()
    patient_phone_raw = (payload.patient_phone or "").strip()
    phone_digits = re.sub(r"\D", "", patient_phone_raw)
    service_title = (payload.service_title or "").strip()
    date_str = (payload.appointment_date or "").strip()
    time_str = (payload.appointment_time or "").strip()

    is_workshop = (getattr(company, "business_type", "clinic") or "clinic").strip().lower() == "workshop"
    if not patient_name or not service_title:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Informe o nome do cliente e o serviço desejado."
                if is_workshop
                else "Informe o nome do paciente e o serviço/consulta desejado."
            ),
        )
    if require_phone and len(phone_digits) < 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe um telefone/WhatsApp válido com DDD (mínimo 10 dígitos) para confirmação do agendamento.",
        )
    if not DATE_RE.match(date_str) or not TIME_RE.match(time_str):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe data (YYYY-MM-DD) e horário (HH:MM) válidos.",
        )

    prof_name = (payload.professional_name or "").strip()[:120]
    booked = await _find_booked_times(db, company.id, date_str, prof_name)
    if time_str in booked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"O horário {time_str} do dia {date_str} já está ocupado. Escolha outro horário livre.",
        )

    default_plan = "Não informado" if is_workshop else "Particular"
    appt = Appointment(
        company_id=company.id,
        patient_name=patient_name[:120],
        patient_phone=(payload.patient_phone or "").strip()[:50],
        service_title=service_title[:150],
        professional_name=prof_name,
        appointment_date=date_str,
        appointment_time=time_str,
        insurance_plan=(payload.insurance_plan or default_plan).strip()[:80] or default_plan,
        notes=(payload.notes or "").strip()[:400],
        attachment_url=(payload.attachment_url or "").strip()[:400],
        source=(payload.source or "web").strip()[:20],
        status="agendado",
    )
    db.add(appt)
    await db.commit()
    await db.refresh(appt)
    return appt


@router.post("/companies/{slug}/appointments/read-exam-photo")
async def read_exam_request_photo(
    slug: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    """
    Permite ao paciente fotografar/enviar o pedido médico ou guia do SUS no agendamento online.
    Salva a foto para a recepção conferir e usa Gemini Vision para listar os exames automaticamente!
    """
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")
    if company.is_subscription_blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta clínica está temporariamente pausada para agendamentos online.",
        )

    content_type = (file.content_type or "image/jpeg").split(";")[0].strip().lower()
    if not content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Envie uma foto válida da guia ou pedido médico (JPG, PNG ou WebP).",
        )
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Imagem vazia.")
    if len(image_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Foto muito grande (máx. 10 MB).")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        ext = ".png" if "png" in content_type else (".webp" if "webp" in content_type else ".jpg")

    btype = (getattr(company, "business_type", "clinic") or "clinic").strip().lower()
    folder_name = "omnisite_ai/oficina" if btype == "workshop" else "omnisite_ai/guias"
    attachment_url = ""
    try:
        attachment_url = await save_media_bytes(image_bytes, ext=ext, folder=folder_name)
    except Exception as err:
        print(f"[Aviso] Falha ao salvar foto anexa: {err}")

    available_services = [s.title for s in (company.services or []) if s.is_available is not False]
    parsed = await ai_service.parse_exam_request_image(
        image_bytes=image_bytes,
        mime_type=content_type,
        company_name=company.name,
        available_services=available_services,
        business_type=btype,
    )
    return {
        **parsed,
        "attachment_url": attachment_url,
    }


@router.post("/companies/{slug}/appointments", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
async def create_public_appointment(
    slug: str,
    payload: AppointmentCreate,
    db: AsyncSession = Depends(get_db),
):
    """Cria um agendamento online pela vitrine pública com bloqueio de horário duplo."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")
    return await _create_appointment_internal(db, company, payload, enforce_subscription=True, require_phone=True)


@router.post("/companies/{slug}/appointments/manual", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
async def create_manual_appointment(
    slug: str,
    payload: AppointmentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Permite à recepção lançar agendamento manual no painel."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")
    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")
    payload.source = payload.source or "manual"
    return await _create_appointment_internal(db, company, payload, enforce_subscription=False)


@router.get("/companies/{slug}/appointments", response_model=List[AppointmentOut])
async def list_company_appointments(
    slug: str,
    date: Optional[str] = Query(None, description="Filtrar por data YYYY-MM-DD"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lista agendamentos da empresa ordenados por data e horário."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")
    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    query = select(Appointment).where(Appointment.company_id == company.id)
    if date and DATE_RE.match(date):
        query = query.where(Appointment.appointment_date == date)
    query = query.order_by(asc(Appointment.appointment_date), asc(Appointment.appointment_time)).limit(150)

    appts_res = await db.execute(query)
    return appts_res.scalars().all()


def build_appointment_status_message(company: Company, appt: Appointment) -> str:
    """Monta mensagem automática de WhatsApp adaptada para Clínica ou Oficina."""
    btype = (getattr(company, "business_type", "clinic") or "clinic").strip().lower()
    date_br = "/".join(reversed(appt.appointment_date.split("-"))) if "-" in (appt.appointment_date or "") else (appt.appointment_date or "")
    name = appt.patient_name or "Cliente"
    srv = appt.service_title or "Atendimento"
    prof_txt = f" com *{appt.professional_name}*" if appt.professional_name else ""
    vehicle = appt.insurance_plan or "seu veículo"

    if btype == "workshop":
        if appt.status == "confirmado":
            return (
                f"Olá {name}! 🔧 Seu veículo (*{vehicle}*) está confirmado na *{company.name}* "
                f"para *{srv}* ({date_br} às {appt.appointment_time}). Avisaremos por aqui sobre o andamento!"
            )
        if appt.status == "em_atendimento":
            return (
                f"Olá {name}! 🛠️ Seu veículo (*{vehicle}*) já entrou *em manutenção* na *{company.name}* "
                f"(*{srv}*). Assim que finalizar, te avisamos aqui!"
            )
        if appt.status == "concluido":
            return (
                f"Ótima notícia, {name}! 🚗✅ O serviço *{srv}* no seu veículo (*{vehicle}*) "
                f"na *{company.name}* já está *PRONTO PARA RETIRADA*!"
            )
        if appt.status == "cancelado":
            return (
                f"Olá {name}, informamos que o agendamento #{appt.id} (*{srv}* em {date_br} às {appt.appointment_time}) "
                f"na *{company.name}* foi cancelado. Se quiser remarcar, é só responder por aqui!"
            )
        return ""

    # Clínica / Agenda padrão
    if appt.status == "confirmado":
        return (
            f"Olá {name}! ✅ Seu agendamento na *{company.name}* para *{srv}*{prof_txt} "
            f"no dia *{date_br} às {appt.appointment_time}* está *CONFIRMADO*! Esperamos você."
        )
    if appt.status == "em_atendimento":
        return (
            f"Olá {name}! Estamos prontos para o seu atendimento de *{srv}*{prof_txt} na *{company.name}*. 😊"
        )
    if appt.status == "concluido":
        return (
            f"Obrigado por escolher a *{company.name}*, {name}! 💙 "
            f"Esperamos que seu atendimento de *{srv}* tenha sido excelente. Precisando de novo agendamento, é só chamar por aqui!"
        )
    if appt.status == "cancelado":
        return (
            f"Olá {name}, informamos que o agendamento #{appt.id} (*{srv}* em {date_br} às {appt.appointment_time}) "
            f"na *{company.name}* foi cancelado. Se desejar reagendar, é só responder por aqui!"
        )
    return ""


@router.put("/appointments/{appointment_id}/status", response_model=AppointmentOut)
async def update_appointment_status(
    appointment_id: int,
    payload: AppointmentStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(Appointment).where(Appointment.id == appointment_id))
    appt = res.scalar_one_or_none()
    if not appt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agendamento não encontrado.")
    if current_user.role != "admin" and current_user.company_id != appt.company_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    next_status = (payload.status or "").strip().lower()
    if next_status not in VALID_APPOINTMENT_STATUSES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Status de agendamento inválido.")

    appt.status = next_status
    await db.commit()
    await db.refresh(appt)

    # Notificação automática no WhatsApp (Clínica e Oficina) quando o cliente tem telefone cadastrado
    if appt.patient_phone and next_status in {"confirmado", "em_atendimento", "concluido", "cancelado"}:
        comp_res = await db.execute(select(Company).where(Company.id == appt.company_id))
        company = comp_res.scalar_one_or_none()
        if company and (company.whatsapp_enabled or company.whatsapp_provider == "simulator"):
            status_msg = build_appointment_status_message(company, appt)
            if status_msg:
                try:
                    from app.routers.whatsapp import get_or_create_conversation
                    await whatsapp_service.send_text(company, appt.patient_phone, status_msg)
                    conv = await get_or_create_conversation(
                        db, company.id, appt.patient_phone, appt.patient_name
                    )
                    db.add(
                        WhatsAppMessage(
                            conversation_id=conv.id,
                            sender="system",
                            message_type="text",
                            text=status_msg,
                        )
                    )
                    await db.commit()
                except Exception as err:
                    print(f"[Aviso] Falha ao notificar status do agendamento #{appt.id} no WhatsApp: {err}")

    return appt


@router.delete("/appointments/{appointment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_appointment(
    appointment_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(Appointment).where(Appointment.id == appointment_id))
    appt = res.scalar_one_or_none()
    if not appt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agendamento não encontrado.")
    if current_user.role != "admin" and current_user.company_id != appt.company_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    await db.delete(appt)
    await db.commit()
