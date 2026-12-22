from datetime import datetime, timedelta, timezone
import re
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    Appointment,
    Company,
    User,
    WEEKDAY_KEYS,
    _get_brazil_tz,
    _parse_hhmm,
)
from app.routers.auth import get_current_user
from app.schemas import AppointmentCreate, AppointmentOut, AppointmentStatusUpdate

router = APIRouter(tags=["Agenda & Agendamentos"])

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")
VALID_APPOINTMENT_STATUSES = {"agendado", "confirmado", "em_atendimento", "concluido", "cancelado"}


def _format_hhmm(total_minutes: int) -> str:
    h = (total_minutes // 60) % 24
    m = total_minutes % 60
    return f"{h:02d}:{m:02d}"


def _build_day_slots(company: Company, date_str: str) -> tuple[list[str], bool]:
    """
    Gera todos os horários possíveis de um dia (YYYY-MM-DD) respeitando:
    - A grade semanal `auto_hours_schedule` da empresa (se cadastrada);
    - Ou padrão comercial (Seg–Sex 08:00–18:00, Sáb 08:00–12:00, Dom fechado) quando não configurada.
    Retorna (lista_de_horarios, is_closed_day).
    """
    try:
        target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Data inválida. Use o formato YYYY-MM-DD.",
        )

    day_key = WEEKDAY_KEYS[target_date.weekday()]
    slot_step = max(10, min(180, int(getattr(company, "booking_slot_minutes", 30) or 30)))
    schedule = company.auto_hours_schedule or {}

    if getattr(company, "auto_hours_enabled", False) and isinstance(schedule, dict) and day_key in schedule:
        cfg = schedule[day_key] or {}
        if not cfg.get("enabled", False):
            return [], True
        start_min = _parse_hhmm(cfg.get("open"))
        end_min = _parse_hhmm(cfg.get("close"))
        if start_min is None or end_min is None:
            return [], True
    else:
        if day_key == "sun":
            return [], True
        if day_key == "sat":
            start_min, end_min = 8 * 60, 12 * 60
        else:
            start_min, end_min = 8 * 60, 18 * 60

    if end_min <= start_min:
        return [], True

    slots: list[str] = []
    cur = start_min
    while cur + slot_step <= end_min:
        slots.append(_format_hhmm(cur))
        cur += slot_step
    return slots, False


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
        all_slots, is_closed = _build_day_slots(company, d)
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

    all_slots, closed_day = _build_day_slots(company, date)
    if closed_day:
        return {
            "date": date,
            "closed_day": True,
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
        "slot_minutes": company.booking_slot_minutes or 30,
        "available_slots": available,
        "booked_slots": sorted(booked),
    }


async def _create_appointment_internal(
    db: AsyncSession,
    company: Company,
    payload: AppointmentCreate,
    enforce_subscription: bool = True,
) -> Appointment:
    if enforce_subscription and company.is_subscription_blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta clínica está temporariamente pausada para agendamentos online.",
        )

    patient_name = (payload.patient_name or "").strip()
    service_title = (payload.service_title or "").strip()
    date_str = (payload.appointment_date or "").strip()
    time_str = (payload.appointment_time or "").strip()

    if not patient_name or not service_title:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe o nome do paciente e o serviço/consulta desejado.",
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

    appt = Appointment(
        company_id=company.id,
        patient_name=patient_name[:120],
        patient_phone=(payload.patient_phone or "").strip()[:50],
        service_title=service_title[:150],
        professional_name=prof_name,
        appointment_date=date_str,
        appointment_time=time_str,
        insurance_plan=(payload.insurance_plan or "Particular").strip()[:80] or "Particular",
        notes=(payload.notes or "").strip()[:400],
        source=(payload.source or "web").strip()[:20],
        status="agendado",
    )
    db.add(appt)
    await db.commit()
    await db.refresh(appt)
    return appt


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
    return await _create_appointment_internal(db, company, payload, enforce_subscription=True)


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
