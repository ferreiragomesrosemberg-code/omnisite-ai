from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import re
import time
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc
from typing import List

from app.database import get_db
from app.models import Appointment, Company, Order, User, WhatsAppConversation, WhatsAppMessage
from app.schemas import OrderCreate, OrderStatusUpdate, OrderOut
from app.routers.auth import get_current_user
from app.routers.whatsapp import get_or_create_conversation
from app.services.whatsapp_service import build_order_status_message, whatsapp_service

router = APIRouter(tags=["Pedidos Online"])

# Trava anti-trote / anti-spam em memória para pedidos pelo site: máx. 3 pedidos a cada 15 min por IP
ORDER_RATE_LIMIT_MAX = 3
ORDER_RATE_LIMIT_WINDOW_SECONDS = 900
_order_requests_by_ip: dict[str, list[float]] = defaultdict(list)


def check_order_rate_limit(client_ip: str):
    now = time.monotonic()
    recent = [t for t in _order_requests_by_ip[client_ip] if now - t < ORDER_RATE_LIMIT_WINDOW_SECONDS]
    if len(recent) >= ORDER_RATE_LIMIT_MAX:
        _order_requests_by_ip[client_ip] = recent
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Muitos pedidos enviados em pouco tempo. Para fazer um novo pedido, aguarde alguns minutos ou fale pelo WhatsApp da loja.",
        )
    recent.append(now)
    _order_requests_by_ip[client_ip] = recent


# Tempo máximo (minutos) aguardando confirmação 'SIM' no WhatsApp antes de descartar por segurança
ORDER_CONFIRM_TIMEOUT_MINUTES = 15
_NON_REVENUE_STATUSES = {"cancelado", "aguardando_confirmacao", "descartado_seguranca"}


def _resolve_security_mode(company: Company) -> str:
    mode = (getattr(company, "web_order_security_mode", None) or "none").strip().lower()
    if mode in ("prepaid_pix", "confirm_all_whatsapp", "smart_shield"):
        return mode
    if getattr(company, "require_prepaid_pix_web", False):
        return "prepaid_pix"
    return "none"


async def _expire_unconfirmed_orders(db: AsyncSession, company_id: int) -> int:
    """Move pedidos aguardando confirmação há mais de 15 min para descartado_seguranca."""
    res = await db.execute(
        select(Order).where(
            Order.company_id == company_id,
            Order.status == "aguardando_confirmacao",
        )
    )
    pending = list(res.scalars().all())
    if not pending:
        return 0
    now_utc = datetime.now(timezone.utc)
    cutoff = now_utc - timedelta(minutes=ORDER_CONFIRM_TIMEOUT_MINUTES)
    changed = 0
    for o in pending:
        dt = _ensure_utc(o.created_at)
        if dt and dt <= cutoff:
            o.status = "descartado_seguranca"
            o.security_note = (
                f"🚫 Descartado automaticamente após {ORDER_CONFIRM_TIMEOUT_MINUTES} min sem confirmação no WhatsApp"
            )
            changed += 1
    if changed:
        await db.commit()
    return changed


async def _is_verified_returning_customer(db: AsyncSession, company_id: int, phone: str) -> bool:
    """Verifica se o telefone já tem pedido válido/concluído anterior nesta empresa."""
    target_key = _normalize_customer_phone_key(phone)
    if not target_key or len(target_key) < 8:
        return False
    res = await db.execute(
        select(Order).where(
            Order.company_id == company_id,
            Order.status.in_(("novo", "em_preparo", "concluido")),
        )
    )
    for o in res.scalars().all():
        if _normalize_customer_phone_key(o.customer_phone) == target_key:
            return True
    return False


def _evaluate_smart_shield(payload: OrderCreate, is_returning: bool) -> tuple[bool, str]:
    """
    Avalia se o pedido pelo site precisa de confirmação no WhatsApp no modo Escudo Inteligente IA.
    Retorna (needs_confirmation, reason_note).
    """
    reasons: list[str] = []
    phone_digits = re.sub(r"\D", "", payload.customer_phone or "")
    if len(phone_digits) < 10:
        reasons.append("telefone incompleto")

    delivery_low = (payload.delivery_type or "").lower()
    raw_addr = (payload.address or "").strip()
    if "entrega" in delivery_low:
        has_gps = "http" in raw_addr.lower()
        clean_addr = re.sub(r"https?://\S+", "", raw_addr).replace("| GPS:", "").strip()
        has_number = bool(re.search(r"\d+", clean_addr))
        if not has_gps and (len(clean_addr) < 10 or not has_number):
            reasons.append("endereço sem número ou incompleto")

    total_val = _parse_brl_amount(payload.total_display)
    pay_low = (payload.payment_method or "").lower()
    if not is_returning and total_val >= 120.0 and "dinheiro" in pay_low:
        reasons.append("cliente novo com valor alto em dinheiro")

    if not is_returning and not reasons:
        reasons.append("1º pedido pelo site (cliente novo)")

    if reasons:
        return True, "🛡️ Aguardando confirmação no WhatsApp (" + " • ".join(reasons) + ")"
    return False, "✅ Cliente verificado (já comprou antes)"


@router.post("/companies/{slug}/orders", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
async def create_order(
    slug: str,
    payload: OrderCreate,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """Recebe e salva um novo pedido feito pelo visitante na vitrine, aplicando o Escudo Anti-Trote configurado."""
    client_ip = request.client.host if request.client else "unknown"
    check_order_rate_limit(client_ip)

    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if company.is_subscription_blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta loja está temporariamente pausada para pedidos online.",
        )

    if not company.effective_is_open:
        auto_note = (company.auto_hours_status_note or "").strip()
        msg = (company.closed_message or "").strip() or (
            auto_note + "." if auto_note and "automático" in auto_note else (
                f"Estamos fechados para pedidos no momento."
                + (f" Horário: {company.hours}." if company.hours else "")
            )
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    source = payload.source or "web"
    sec_mode = _resolve_security_mode(company)
    initial_status = "novo"
    payment_method = payload.payment_method
    security_note = ""
    send_wa_confirm = False

    if source == "web":
        if sec_mode == "prepaid_pix":
            initial_status = "aguardando_pix"
            payment_method = "Pix (Antecipado)"
            security_note = "💳 Aguardando pagamento Pix antecipado"
        elif sec_mode == "confirm_all_whatsapp":
            initial_status = "aguardando_confirmacao"
            security_note = "💬 Aguardando confirmação 'SIM' no WhatsApp"
            send_wa_confirm = True
        elif sec_mode == "smart_shield":
            is_returning = await _is_verified_returning_customer(db, company.id, payload.customer_phone)
            needs_confirm, reason_note = _evaluate_smart_shield(payload, is_returning)
            security_note = reason_note
            if needs_confirm:
                initial_status = "aguardando_confirmacao"
                send_wa_confirm = True

    new_order = Order(
        company_id=company.id,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        source=source,
        delivery_type=payload.delivery_type,
        address=payload.address,
        payment_method=payment_method,
        items_text=payload.items_text,
        total_display=payload.total_display,
        status=initial_status,
        security_note=security_note[:250],
    )
    db.add(new_order)
    await db.commit()
    await db.refresh(new_order)

    # Dispara pedido de confirmação automático no WhatsApp conectado (QR Code / Cloud / Simulador)
    if send_wa_confirm and payload.customer_phone:
        addr_line = f"\n📍 *Endereço:* {payload.address}" if payload.address else ""
        confirm_msg = (
            f"🛡️ *Confirmação Rápida — {company.name}*\n\n"
            f"Olá *{payload.customer_name}*! Recebemos seu *Pedido #{new_order.id}* pelo site "
            f"({payload.total_display or 'valor a confirmar'} • {payment_method}).{addr_line}\n\n"
            f"👉 Responda *SIM* em até {ORDER_CONFIRM_TIMEOUT_MINUTES} minutos para confirmarmos e mandar direto para o preparo!\n"
            f"_(Se não foi você quem pediu, responda *NÃO* que cancelamos na hora.)_"
        )
        try:
            await whatsapp_service.send_text(company, payload.customer_phone, confirm_msg)
            conv = await get_or_create_conversation(
                db, company.id, payload.customer_phone, payload.customer_name
            )
            db.add(
                WhatsAppMessage(
                    conversation_id=conv.id,
                    sender="system",
                    message_type="text",
                    text=confirm_msg,
                )
            )
            await db.commit()
        except Exception as err:
            print(f"[Aviso] Falha ao enviar confirmação anti-trote no WhatsApp: {err}")

    return new_order


@router.post("/companies/{slug}/orders/manual", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
async def create_manual_order(
    slug: str,
    payload: OrderCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Permite ao balcão/dono lançar pedido manual no painel sem trava de IP ou Pix web."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    customer_name = (payload.customer_name or "").strip()
    items_text = (payload.items_text or "").strip()
    if not customer_name or not items_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe o nome do cliente e os itens do pedido.",
        )

    new_order = Order(
        company_id=company.id,
        customer_name=customer_name[:100],
        customer_phone=(payload.customer_phone or "").strip()[:50],
        source=(payload.source or "whatsapp").strip()[:20],
        delivery_type=(payload.delivery_type or "Entrega").strip()[:30],
        address=(payload.address or "").strip()[:250],
        payment_method=(payload.payment_method or "Pix").strip()[:40],
        items_text=items_text,
        total_display=(payload.total_display or "").strip()[:40],
        status="novo",
    )
    db.add(new_order)
    await db.commit()
    await db.refresh(new_order)
    return new_order

@router.get("/companies/{slug}/orders", response_model=List[OrderOut])
async def list_company_orders(
    slug: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Lista os pedidos mais recentes da empresa (somente Admin ou Dono daquela empresa)."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    await _expire_unconfirmed_orders(db, company.id)

    orders_res = await db.execute(
        select(Order).where(Order.company_id == company.id).order_by(desc(Order.id)).limit(80)
    )
    return orders_res.scalars().all()

@router.put("/orders/{order_id}/status", response_model=OrderOut)
async def update_order_status(
    order_id: int,
    payload: OrderStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Atualiza o status do pedido (novo, em_preparo, concluido, cancelado)."""
    res = await db.execute(select(Order).where(Order.id == order_id))
    order = res.scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pedido não encontrado.")

    if current_user.role != "admin" and current_user.company_id != order.company_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    order.status = payload.status
    await db.commit()
    await db.refresh(order)

    # Notificação automática no WhatsApp quando o pedido tem telefone do cliente
    if order.customer_phone and payload.status in {"em_preparo", "concluido", "cancelado"}:
        comp_res = await db.execute(select(Company).where(Company.id == order.company_id))
        company = comp_res.scalar_one_or_none()
        if company and (company.whatsapp_enabled or company.whatsapp_provider == "simulator"):
            status_msg = build_order_status_message(company.name, order)
            await whatsapp_service.send_text(company, order.customer_phone, status_msg)
            conv = await get_or_create_conversation(
                db, company.id, order.customer_phone, order.customer_name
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

    return order


@router.delete("/orders/{order_id}")
async def delete_order(
    order_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Exclui permanentemente uma comanda/pedido (remove também dos relatórios)."""
    res = await db.execute(select(Order).where(Order.id == order_id))
    order = res.scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pedido não encontrado.")

    if current_user.role != "admin" and current_user.company_id != order.company_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    await db.delete(order)
    await db.commit()
    return {"deleted": True, "order_id": order_id}


def _parse_brl_amount(text: str) -> float:
    if not text:
        return 0.0
    normalized = re.sub(r"(\d):(\d{2})\b", r"\1,\2", str(text))
    cleaned = re.sub(r"[^\d.,]", "", normalized)
    if not cleaned:
        return 0.0
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        cleaned = cleaned.replace(",", ".")
    elif "." in cleaned:
        if len(cleaned.split(".")[-1]) == 3:
            cleaned = cleaned.replace(".", "")
    try:
        return float(cleaned)
    except ValueError:
        return 0.0


def _extract_item_counts(items_text: str) -> list[tuple[str, int]]:
    results: list[tuple[str, int]] = []
    for raw_line in (items_text or "").splitlines():
        line = raw_line.strip().lstrip("•-*").strip()
        if not line:
            continue
        low = line.lower()
        if low.startswith("taxa de entrega") or low.startswith("cupom") or low.startswith("desconto"):
            continue
        m = re.match(r"^(\d+)\s*[xX]\s+(.+)$", line)
        if m:
            qty = int(m.group(1))
            name = m.group(2).strip()
        else:
            qty = 1
            name = line
        # Remove preço no final entre parênteses, ex: "(R$ 20,00)" mantendo variação ex: "(Simples)"
        name = re.sub(r"\s*\((?:R\$\s*)?\d+(?:[.,:]\d{1,2})?\)\s*$", "", name).strip()
        if name:
            results.append((name, max(1, qty)))
    return results


@router.get("/companies/{slug}/reports")
async def get_company_reports(
    slug: str,
    days: int = Query(default=30, ge=0, le=365),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Relatório gerencial de vendas, canais, itens mais vendidos e economia estimada vs iFood."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    # Privacidade financeira: relatórios são exclusivos do login vinculado à própria empresa
    if current_user.company_id != company.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Relatórios financeiros são exclusivos do login da própria empresa.",
        )

    stmt = select(Order).where(Order.company_id == company.id).order_by(desc(Order.id))
    orders_res = await db.execute(stmt)
    all_orders = list(orders_res.scalars().all())

    now_utc = datetime.now(timezone.utc)
    if days > 0:
        cutoff = now_utc - timedelta(days=days)
        filtered = []
        for o in all_orders:
            created = o.created_at
            if created is None:
                filtered.append(o)
                continue
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            if created >= cutoff:
                filtered.append(o)
    else:
        filtered = all_orders

    valid_orders = [o for o in filtered if (o.status or "").lower() not in _NON_REVENUE_STATUSES]
    cancelled_orders = sum(1 for o in filtered if (o.status or "").lower() == "cancelado")

    total_revenue = 0.0
    by_source = {"whatsapp": 0, "web": 0}
    revenue_by_source = {"whatsapp": 0.0, "web": 0.0}
    by_delivery_type: Counter[str] = Counter()
    by_payment: Counter[str] = Counter()
    item_counter: Counter[str] = Counter()
    coupons_used = 0

    for o in valid_orders:
        val = _parse_brl_amount(o.total_display)
        total_revenue += val
        src = "whatsapp" if (o.source or "").lower() == "whatsapp" else "web"
        by_source[src] += 1
        revenue_by_source[src] += val
        by_delivery_type[o.delivery_type or "Entrega"] += 1
        by_payment[o.payment_method or "Outro"] += 1
        if "cupom" in (o.items_text or "").lower():
            coupons_used += 1
        for item_name, qty in _extract_item_counts(o.items_text):
            item_counter[item_name] += qty

    total_orders = len(valid_orders)
    avg_ticket = round(total_revenue / total_orders, 2) if total_orders > 0 else 0.0
    total_revenue = round(total_revenue, 2)

    btype = (getattr(company, "business_type", "delivery") or "delivery").strip().lower()
    appointments_report = None
    if btype in ("clinic", "workshop", "salon"):
        appts_res = await db.execute(
            select(Appointment).where(Appointment.company_id == company.id).order_by(desc(Appointment.id))
        )
        all_appts = list(appts_res.scalars().all())
        if days > 0:
            cutoff = now_utc - timedelta(days=days)
            filtered_appts = []
            for a in all_appts:
                created = a.created_at
                if created is None:
                    filtered_appts.append(a)
                    continue
                if created.tzinfo is None:
                    created = created.replace(tzinfo=timezone.utc)
                if created >= cutoff:
                    filtered_appts.append(a)
        else:
            filtered_appts = all_appts

        valid_appts = [a for a in filtered_appts if a.status != "cancelado"]
        cancelled_appts = len(filtered_appts) - len(valid_appts)
        completed_appts = sum(1 for a in valid_appts if a.status == "concluido")
        confirmed_appts = sum(1 for a in valid_appts if a.status in ("confirmado", "em_atendimento"))
        with_photo = sum(1 for a in valid_appts if (a.attachment_url or "").strip())

        appt_by_source = {"whatsapp": 0, "web": 0, "manual": 0}
        srv_counter: Counter[str] = Counter()
        prof_counter: Counter[str] = Counter()
        plan_counter: Counter[str] = Counter()
        for a in valid_appts:
            src = (a.source or "web").strip().lower()
            if src not in appt_by_source:
                src = "web"
            appt_by_source[src] += 1
            if (a.service_title or "").strip():
                srv_counter[a.service_title.strip()] += 1
            if (a.professional_name or "").strip():
                prof_counter[a.professional_name.strip()] += 1
            if (a.insurance_plan or "").strip():
                plan_counter[a.insurance_plan.strip()] += 1

        total_appts_all = len(filtered_appts)
        attendance_rate = round((len(valid_appts) / total_appts_all) * 100) if total_appts_all > 0 else 100
        auto_appts = appt_by_source["whatsapp"] + appt_by_source["web"]
        appointments_report = {
            "total_appointments": len(valid_appts),
            "completed_appointments": completed_appts,
            "confirmed_appointments": confirmed_appts,
            "cancelled_appointments": cancelled_appts,
            "attendance_rate": attendance_rate,
            "automated_appointments": auto_appts,
            "estimated_minutes_saved": auto_appts * 6,
            "with_photo_attachment": with_photo,
            "by_source": appt_by_source,
            "top_services": [{"name": n, "qty": q} for n, q in srv_counter.most_common(8)],
            "top_professionals": [{"name": n, "qty": q} for n, q in prof_counter.most_common(8)],
            "by_plan": dict(plan_counter.most_common(6)),
        }

    return {
        "company_name": company.name,
        "business_type": btype,
        "days": days,
        "total_orders": total_orders,
        "cancelled_orders": cancelled_orders,
        "total_revenue": total_revenue,
        "average_ticket": avg_ticket,
        "coupons_used": coupons_used,
        "by_source": by_source,
        "revenue_by_source": {k: round(v, 2) for k, v in revenue_by_source.items()},
        "by_delivery_type": dict(by_delivery_type),
        "by_payment": dict(by_payment),
        "top_items": [
            {"name": name, "qty": qty}
            for name, qty in item_counter.most_common(8)
        ],
        "ifood_savings_15": round(total_revenue * 0.15, 2),
        "ifood_savings_23": round(total_revenue * 0.23, 2),
        "appointments_report": appointments_report,
    }


def _normalize_customer_phone_key(raw_phone: str) -> str:
    digits = re.sub(r"\D", "", str(raw_phone or ""))
    if not digits:
        return ""
    if digits.startswith("55") and len(digits) >= 12:
        digits = digits[2:]
    return digits[-11:] if len(digits) > 11 else digits


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


async def build_company_crm_data(db: AsyncSession, company: Company) -> dict:
    """Consolida a base de clientes (CRM) de uma empresa a partir de Pedidos, Agendamentos e WhatsApp."""
    btype = (getattr(company, "business_type", "delivery") or "delivery").strip().lower()

    orders_res = await db.execute(
        select(Order).where(Order.company_id == company.id).order_by(desc(Order.id))
    )
    all_orders = list(orders_res.scalars().all())

    appts_res = await db.execute(
        select(Appointment).where(Appointment.company_id == company.id).order_by(desc(Appointment.id))
    )
    all_appts = list(appts_res.scalars().all())

    conv_res = await db.execute(
        select(WhatsAppConversation)
        .where(WhatsAppConversation.company_id == company.id)
        .order_by(desc(WhatsAppConversation.updated_at))
    )
    all_convs = list(conv_res.scalars().all())

    customers: dict[str, dict] = {}

    def get_entry(name: str, phone: str) -> dict | None:
        clean_name = (name or "").strip()
        clean_phone = (phone or "").strip()
        phone_key = _normalize_customer_phone_key(clean_phone)
        if phone_key:
            key = f"p:{phone_key}"
        elif clean_name:
            key = f"n:{clean_name.lower()}"
        else:
            return None

        entry = customers.get(key)
        if not entry:
            entry = {
                "key": key,
                "name": clean_name or "Cliente sem nome",
                "phone": clean_phone,
                "orders_count": 0,
                "appointments_count": 0,
                "total_spent": 0.0,
                "last_visit": None,
                "last_summary": "",
                "extra_info": "",
                "channels": set(),
            }
            customers[key] = entry
        else:
            if clean_name and (entry["name"] in ("Cliente sem nome", "Cliente WhatsApp", "") or len(clean_name) > len(entry["name"])):
                entry["name"] = clean_name
            if clean_phone and not entry["phone"]:
                entry["phone"] = clean_phone
        return entry

    def touch_visit(entry: dict, dt: datetime | None, summary: str = "", extra: str = ""):
        dt_utc = _ensure_utc(dt)
        if dt_utc and (entry["last_visit"] is None or dt_utc > entry["last_visit"]):
            entry["last_visit"] = dt_utc
            if summary:
                entry["last_summary"] = summary
            if extra:
                entry["extra_info"] = extra
        else:
            if summary and not entry["last_summary"]:
                entry["last_summary"] = summary
            if extra and not entry["extra_info"]:
                entry["extra_info"] = extra

    # 1. Pedidos válidos
    for o in all_orders:
        if (o.status or "").lower() in _NON_REVENUE_STATUSES:
            continue
        entry = get_entry(o.customer_name, o.customer_phone)
        if not entry:
            continue
        entry["orders_count"] += 1
        entry["total_spent"] += _parse_brl_amount(o.total_display)
        src = "whatsapp" if (o.source or "").lower() == "whatsapp" else "web"
        entry["channels"].add(src)
        first_item = next((ln.strip().lstrip("•-*").strip() for ln in (o.items_text or "").splitlines() if ln.strip()), "")
        touch_visit(entry, o.created_at, summary=first_item[:90], extra=(o.address or "").strip()[:100])

    # 2. Agendamentos válidos (Clínicas & Oficinas)
    for a in all_appts:
        if (a.status or "").lower() == "cancelado":
            continue
        entry = get_entry(a.patient_name, a.patient_phone)
        if not entry:
            continue
        entry["appointments_count"] += 1
        src = (a.source or "web").strip().lower()
        entry["channels"].add(src if src in ("whatsapp", "web", "manual") else "web")
        summary = (a.service_title or "").strip()
        if (a.professional_name or "").strip():
            summary = f"{summary} ({a.professional_name.strip()})"
        touch_visit(entry, a.created_at, summary=summary[:100], extra=(a.insurance_plan or "").strip()[:80])

    # 3. Conversas WhatsApp IA (captura também contatos que conversaram no Zap)
    for conv in all_convs:
        entry = get_entry(conv.customer_name or "Cliente WhatsApp", conv.customer_phone)
        if not entry:
            continue
        entry["channels"].add("whatsapp")
        touch_visit(entry, conv.updated_at or conv.created_at, summary="Contato via WhatsApp IA")

    now_utc = datetime.now(timezone.utc)
    result_list = []
    for entry in customers.values():
        interactions = entry["orders_count"] + entry["appointments_count"]
        last_dt = entry["last_visit"]
        days_since = max(0, int((now_utc - last_dt).total_seconds() // 86400)) if last_dt else None
        result_list.append({
            "key": entry["key"],
            "name": entry["name"],
            "phone": entry["phone"],
            "orders_count": entry["orders_count"],
            "appointments_count": entry["appointments_count"],
            "interactions_count": interactions,
            "total_spent": round(entry["total_spent"], 2),
            "last_visit": last_dt.isoformat() if last_dt else None,
            "days_since_last_visit": days_since,
            "last_summary": entry["last_summary"],
            "extra_info": entry["extra_info"],
            "channels": sorted(entry["channels"]),
        })

    result_list.sort(
        key=lambda c: (c["interactions_count"], c["total_spent"], c["last_visit"] or ""),
        reverse=True,
    )

    total_customers = len(result_list)
    buyers_count = sum(1 for c in result_list if c["interactions_count"] >= 1)
    recurring_customers = sum(1 for c in result_list if c["interactions_count"] >= 2)
    whatsapp_customers = sum(1 for c in result_list if "whatsapp" in c["channels"] or bool(c["phone"]))
    inactive_15d = sum(1 for c in result_list if c["days_since_last_visit"] is not None and c["days_since_last_visit"] >= 15)
    total_spent_all = round(sum(c["total_spent"] for c in result_list), 2)

    return {
        "company_name": company.name,
        "business_type": btype,
        "summary": {
            "total_customers": total_customers,
            "buyers_count": buyers_count,
            "contacts_without_order": max(0, total_customers - buyers_count),
            "recurring_customers": recurring_customers,
            "whatsapp_customers": whatsapp_customers,
            "inactive_15d": inactive_15d,
            "total_spent_all": total_spent_all,
        },
        "customers": result_list,
    }


@router.get("/companies/{slug}/customers")
async def get_company_customers(
    slug: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Base de Clientes (CRM) consolidada e 100% privada do login da própria empresa."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.company_id != company.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A base de clientes (CRM) é exclusiva do login da própria empresa.",
        )

    return await build_company_crm_data(db, company)
