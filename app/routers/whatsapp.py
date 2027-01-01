import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, List, Optional
from urllib.parse import quote
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import PlainTextResponse
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Appointment, Company, Lead, Order, User, WhatsAppConversation, WhatsAppMessage
from app.routers.appointments import _find_booked_times, build_upcoming_schedule_context
from app.routers.auth import get_current_user
from app.routers.leads import VERTICE_SALES_CONTEXT
from app.routers.upload import save_media_bytes
from app.schemas import (
    WhatsAppConfigOut,
    WhatsAppConfigUpdate,
    WhatsAppConversationOut,
    WhatsAppManualReplyRequest,
    WhatsAppMessageOut,
    WhatsAppPauseRequest,
    WhatsAppSimulateRequest,
)
from app.services.ai_service import (
    ai_service,
    build_company_context,
    count_open_orders,
    fetch_customer_last_order,
    fetch_top_selling_items,
    resolve_delivery_time,
)
from app.services.geo_service import reverse_geocode, format_location_message
from app.services.tts_service import synthesize_speech_mp3
from app.services.whatsapp_service import normalize_phone, whatsapp_service

router = APIRouter(tags=["WhatsApp IA"])

VALID_PROVIDERS = {"simulator", "evolution", "cloud_api"}
PLATFORM_AYLA_SLUG = "cibercosmos-ia"
PLATFORM_BUSINESS_TYPE = "platform"

# Rastreia respostas recém-enviadas pela própria IA para que o eco `fromMe=True`
# da Evolution API não acione pausa humana acidentalmente.
_RECENT_AI_TEXTS: list[tuple[float, int, str, str]] = []
_RECENT_AI_AUDIO: list[tuple[float, int, str]] = []


def _prune_recent_ai(now_ts: float) -> None:
    cutoff = now_ts - 120.0
    _RECENT_AI_TEXTS[:] = [item for item in _RECENT_AI_TEXTS if item[0] >= cutoff]
    _RECENT_AI_AUDIO[:] = [item for item in _RECENT_AI_AUDIO if item[0] >= cutoff]


def _remember_ai_text(company_id: int, phone: str, text: str) -> None:
    if not text:
        return
    now_ts = _utcnow().timestamp()
    _prune_recent_ai(now_ts)
    _RECENT_AI_TEXTS.append((now_ts, company_id, normalize_phone(phone), text.strip()))


def _remember_ai_audio(company_id: int, phone: str) -> None:
    now_ts = _utcnow().timestamp()
    _prune_recent_ai(now_ts)
    _RECENT_AI_AUDIO.append((now_ts, company_id, normalize_phone(phone)))


def _is_recent_ai_echo(company_id: int, phone: str, text: str, is_audio: bool = False) -> bool:
    now_ts = _utcnow().timestamp()
    _prune_recent_ai(now_ts)
    clean_phone = normalize_phone(phone)
    if is_audio:
        return any(cid == company_id and p == clean_phone for _, cid, p in _RECENT_AI_AUDIO)
    clean_text = (text or "").strip()
    if not clean_text:
        return False
    return any(cid == company_id and p == clean_phone and t == clean_text for _, cid, p, t in _RECENT_AI_TEXTS)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _is_paused(conv: WhatsAppConversation) -> bool:
    until = _as_utc(conv.ai_paused_until)
    return bool(until and until > _utcnow())


async def _get_company_or_404(db: AsyncSession, slug: str) -> Company:
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Empresa '{slug}' não encontrada.")
    return company


def _check_company_access(current_user: User, company: Company):
    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")


async def get_or_create_conversation(
    db: AsyncSession,
    company_id: int,
    customer_phone: str,
    customer_name: str = "",
) -> WhatsAppConversation:
    clean_phone = normalize_phone(customer_phone)
    res = await db.execute(
        select(WhatsAppConversation).where(
            WhatsAppConversation.company_id == company_id,
            WhatsAppConversation.customer_phone == clean_phone,
        )
    )
    conv = res.scalar_one_or_none()
    now = _utcnow()
    if not conv:
        conv = WhatsAppConversation(
            company_id=company_id,
            customer_phone=clean_phone,
            customer_name=customer_name or "",
            created_at=now,
            updated_at=now,
        )
        db.add(conv)
        await db.flush()
    else:
        if customer_name and not conv.customer_name:
            conv.customer_name = customer_name
        conv.updated_at = now
    return conv


async def process_incoming_whatsapp_event(
    db: AsyncSession,
    company: Company,
    customer_phone: str,
    customer_name: str = "",
    message_text: str = "",
    event_type: str = "text",  # text, audio, image, call, location
    audio_bytes: Optional[bytes] = None,
    audio_mime_type: str = "audio/ogg",
    image_bytes: Optional[bytes] = None,
    image_mime_type: str = "image/jpeg",
    enforce_enabled: bool = True,
    instance_override: str = "",
) -> dict[str, Any]:
    """Pipeline central para processar texto, áudio, imagem (ex: guia de exame) ou ligação no WhatsApp."""
    clean_phone = normalize_phone(customer_phone)
    if not clean_phone:
        return {"handled": False, "reason": "invalid_phone"}

    conv = await get_or_create_conversation(db, company.id, clean_phone, customer_name)
    if instance_override:
        conv.whatsapp_instance = instance_override
    reply_instance = instance_override or getattr(conv, "whatsapp_instance", "") or ""

    # 1. Evento de ligação recebida -> envia auto-resposta convidando para áudio/texto
    if event_type == "call":
        db.add(
            WhatsAppMessage(
                conversation_id=conv.id,
                sender="user",
                message_type="call",
                text="📞 Tentativa de ligação no WhatsApp",
            )
        )
        if enforce_enabled and not company.whatsapp_enabled:
            await db.commit()
            return {"handled": True, "ai_disabled": True, "reply": "", "conversation_id": conv.id}

        auto_reply = (
            company.whatsapp_call_auto_reply
            or "Olá! Não atendemos ligações por aqui, mas pode mandar um áudio ou texto que eu anoto seu pedido em segundos!"
        )
        _remember_ai_text(company.id, clean_phone, auto_reply)
        send_res = await whatsapp_service.send_text(company, clean_phone, auto_reply, instance_override=reply_instance)
        db.add(
            WhatsAppMessage(
                conversation_id=conv.id,
                sender="assistant",
                message_type="text",
                text=auto_reply,
            )
        )
        conv.updated_at = _utcnow()
        await db.commit()
        return {
            "handled": True,
            "event_type": "call",
            "conversation_id": conv.id,
            "reply": auto_reply,
            "delivery": send_res,
            "created_order": None,
            "ai_paused": _is_paused(conv),
        }

    # 2. Carrega histórico anterior antes de gravar a nova mensagem
    hist_res = await db.execute(
        select(WhatsAppMessage)
        .where(WhatsAppMessage.conversation_id == conv.id)
        .order_by(WhatsAppMessage.id)
    )
    previous_messages = list(hist_res.scalars().all())

    uploaded_image_url = ""
    if image_bytes:
        try:
            ext = ".png" if "png" in (image_mime_type or "") else ".jpg"
            uploaded_image_url = await save_media_bytes(image_bytes, ext=ext, folder="omnisite_ai/whatsapp")
        except Exception as err:
            print(f"[Aviso] Falha ao salvar imagem recebida no WhatsApp: {err}")

    if message_text.strip():
        initial_user_text = (
            f"📷 [Foto enviada] {message_text.strip()}" + (f" ({uploaded_image_url})" if uploaded_image_url else "")
            if image_bytes
            else message_text.strip()
        )
    elif image_bytes:
        initial_user_text = "📷 [Foto/Guia enviada pelo cliente]" + (f" {uploaded_image_url}" if uploaded_image_url else "")
    else:
        initial_user_text = "🎤 [Áudio enviado pelo cliente]"

    user_msg = WhatsAppMessage(
        conversation_id=conv.id,
        sender="user",
        message_type="audio" if audio_bytes else ("image" if image_bytes else "text"),
        text=initial_user_text,
    )
    db.add(user_msg)
    conv.updated_at = _utcnow()
    await db.flush()

    # 3. Se a assinatura da loja estiver vencida/suspensa, só registra a mensagem sem agir
    if enforce_enabled and company.is_subscription_blocked:
        await db.commit()
        return {
            "handled": True,
            "subscription_blocked": True,
            "conversation_id": conv.id,
            "reply": "",
            "created_order": None,
            "ai_paused": _is_paused(conv),
        }

    # 3b. Escudo Anti-Trote: confirma ou descarta pedido pendente do site quando o cliente responde SIM ou NÃO no WhatsApp!
    # Funciona mesmo se a IA de atendimento estiver desligada (basta o WhatsApp da loja estar conectado pelo QR Code!)
    raw_reply_check = (message_text or "").strip().lower()
    if raw_reply_check and not audio_bytes and not image_bytes:
        def _phone_tail(p: str) -> str:
            d = re.sub(r"\D", "", str(p or ""))
            if d.startswith("55") and len(d) >= 12:
                d = d[2:]
            return d[-11:] if len(d) > 11 else d

        sender_tail = _phone_tail(clean_phone)
        if sender_tail:
            pend_res = await db.execute(
                select(Order)
                .where(
                    Order.company_id == company.id,
                    Order.status == "aguardando_confirmacao",
                )
                .order_by(desc(Order.id))
            )
            pending_order = next(
                (o for o in pend_res.scalars().all() if _phone_tail(o.customer_phone) == sender_tail),
                None,
            )
            if pending_order:
                norm_ans = re.sub(r"[^\w\sÀ-ÿ👍✅]", "", raw_reply_check).strip()
                is_confirm = norm_ans in (
                    "sim", "s", "ss", "confirmo", "confirmado", "confirmar",
                    "pode fazer", "pode mandar", "pode enviar", "pode preparar",
                    "ok", "blz", "beleza", "isso", "certo", "positivo", "👍", "✅",
                ) or norm_ans.startswith(("sim ", "confirmo ", "pode mandar", "pode fazer"))
                is_deny = norm_ans in (
                    "nao", "não", "n", "cancela", "cancelar", "engano", "trote",
                    "nao pedi", "não pedi", "nao fui eu", "não fui eu", "desisto",
                ) or any(kw in norm_ans for kw in ("nao pedi", "não pedi", "engano", "trote", "nao fui eu", "não fui eu"))

                if is_confirm:
                    pending_order.status = "novo"
                    pending_order.security_note = "✅ Confirmado pelo cliente no WhatsApp"
                    confirm_reply = (
                        f"✅ *Pedido #{pending_order.id} confirmado!* "
                        f"Já enviamos para a cozinha da *{company.name}* e te avisamos por aqui assim que entrar em preparo!"
                    )
                    db.add(
                        WhatsAppMessage(
                            conversation_id=conv.id,
                            sender="system",
                            message_type="text",
                            text=confirm_reply,
                        )
                    )
                    conv.updated_at = _utcnow()
                    await db.commit()
                    send_res = await whatsapp_service.send_text(
                        company, clean_phone, confirm_reply, instance_override=reply_instance
                    )
                    return {
                        "handled": True,
                        "event_type": "order_confirmed",
                        "confirmed_order_id": pending_order.id,
                        "conversation_id": conv.id,
                        "reply": confirm_reply,
                        "delivery": send_res,
                        "created_order": None,
                        "ai_paused": _is_paused(conv),
                    }
                if is_deny:
                    pending_order.status = "descartado_seguranca"
                    pending_order.security_note = "🚫 Negado/cancelado pelo titular do WhatsApp"
                    deny_reply = (
                        f"Obrigado por avisar! Cancelamos o *Pedido #{pending_order.id}* imediatamente por segurança. 🛡️"
                    )
                    db.add(
                        WhatsAppMessage(
                            conversation_id=conv.id,
                            sender="system",
                            message_type="text",
                            text=deny_reply,
                        )
                    )
                    conv.updated_at = _utcnow()
                    await db.commit()
                    send_res = await whatsapp_service.send_text(
                        company, clean_phone, deny_reply, instance_override=reply_instance
                    )
                    return {
                        "handled": True,
                        "event_type": "order_discarded",
                        "discarded_order_id": pending_order.id,
                        "conversation_id": conv.id,
                        "reply": deny_reply,
                        "delivery": send_res,
                        "created_order": None,
                        "ai_paused": _is_paused(conv),
                    }

    if enforce_enabled and not company.whatsapp_enabled:
        await db.commit()
        return {
            "handled": True,
            "ai_disabled": True,
            "conversation_id": conv.id,
            "reply": "",
            "created_order": None,
            "ai_paused": _is_paused(conv),
        }

    # 4. Se a conversa estiver pausada (human takeover), não interfere!
    if _is_paused(conv):
        await db.commit()
        return {
            "handled": True,
            "ai_paused": True,
            "conversation_id": conv.id,
            "reply": "",
            "created_order": None,
        }

    # 5. Chama a IA multimodal (texto, áudio e/ou foto) com o contexto completo
    btype = (getattr(company, "business_type", "delivery") or "delivery").strip().lower()
    is_platform_ayla = btype == PLATFORM_BUSINESS_TYPE or company.slug == PLATFORM_AYLA_SLUG
    is_booking_mode = (not is_platform_ayla) and btype in ("clinic", "workshop", "salon")
    if is_platform_ayla:
        extra_prompt = (company.ai_prompt_context or "").strip()
        full_context = (
            VERTICE_SALES_CONTEXT
            + "\n\nLINK DO MARKETPLACE E LOJAS MODELO AO VIVO: https://omnisite-ai.onrender.com/lojas"
            + (f"\n\nINSTRUÇÕES ADICIONAIS DO ADMINISTRADOR:\n{extra_prompt}" if extra_prompt else "")
        )
        last_order = None
    else:
        top_items = [] if is_booking_mode else await fetch_top_selling_items(db, company.id, limit=5)
        open_orders = 0 if is_booking_mode else await count_open_orders(db, company.id)
        effective_time = "" if is_booking_mode else resolve_delivery_time(company, open_orders)
        last_order = None if is_booking_mode else await fetch_customer_last_order(db, company.id, clean_phone)
        upcoming_schedule = await build_upcoming_schedule_context(db, company) if is_booking_mode else ""
        full_context = build_company_context(
            company,
            top_items=top_items,
            effective_delivery_time=effective_time,
            customer_last_order=last_order,
            upcoming_schedule=upcoming_schedule,
        )
    ai_result = await ai_service.generate_whatsapp_reply(
        company_name=company.name,
        company_rules=full_context,
        user_message=message_text.strip(),
        history=previous_messages,
        customer_name=conv.customer_name or customer_name or (last_order.get("customer_name") if last_order else ""),
        audio_bytes=audio_bytes,
        audio_mime_type=audio_mime_type,
        image_bytes=image_bytes,
        image_mime_type=image_mime_type,
        business_type=PLATFORM_BUSINESS_TYPE if is_platform_ayla else btype,
    )

    transcript = ai_result.get("transcript") or ""
    if audio_bytes and transcript:
        user_msg.text = f"🎤 [Áudio]: {transcript}"

    reply_text = ai_result.get("reply") or ""
    created_order_out = None
    created_appointment_out = None
    created_lead_out = None

    # 6. No modo Ayla Comercial (CiberCosmos IA), captura Lead automaticamente para a aba Interessados!
    lead_data = ai_result.get("create_lead") if is_platform_ayla else None
    if is_platform_ayla and isinstance(lead_data, dict) and lead_data.get("business_name"):
        lead_name = str(lead_data.get("name") or conv.customer_name or "Interessado WhatsApp").strip()[:100]
        lead_biz = str(lead_data.get("business_name") or "").strip()[:120]
        if len(lead_biz) >= 2:
            # Evita duplicar lead do mesmo telefone nas últimas 24h
            cutoff_lead = _utcnow() - timedelta(hours=24)
            dup_res = await db.execute(
                select(Lead)
                .where(Lead.whatsapp == clean_phone, Lead.created_at >= cutoff_lead)
                .order_by(desc(Lead.id))
            )
            existing_lead = dup_res.scalars().first()
            if not existing_lead:
                new_lead = Lead(
                    name=lead_name,
                    business_name=lead_biz,
                    whatsapp=clean_phone[:40],
                    city=str(lead_data.get("city") or "").strip()[:100],
                    segment=str(lead_data.get("segment") or "Comércio Local").strip()[:60],
                    notes=str(lead_data.get("notes") or "Capturado pela Ayla no WhatsApp oficial CiberCosmos IA").strip()[:2000],
                    status="novo",
                )
                db.add(new_lead)
                await db.flush()
                created_lead_out = {
                    "id": new_lead.id,
                    "name": new_lead.name,
                    "business_name": new_lead.business_name,
                    "whatsapp": new_lead.whatsapp,
                    "segment": new_lead.segment,
                }

    # 6a. Trava em código: se pagamento for Dinheiro e ainda não foi perguntado nem informado o troco,
    # pergunta "Precisa de troco para quanto?" antes de enviar à cozinha!
    order_data = None if is_platform_ayla else ai_result.get("create_order")
    if company.effective_is_open and isinstance(order_data, dict) and order_data.get("items_text"):
        pay_low = str(order_data.get("payment_method") or "").lower()
        user_low = (message_text or transcript or "").lower()
        asked_change_recently = any(
            m.sender == "assistant" and "troco" in (m.text or "").lower()
            for m in previous_messages[-4:]
        )
        has_change_info = any(
            kw in pay_low or kw in user_low
            for kw in ("troco", "exato", "certinho", "certo", "trocado", "nota", "sem troco", "não precis", "nao precis")
        )
        if "dinheiro" in pay_low and not asked_change_recently and not has_change_info:
            order_data = None
            total_hint = str(ai_result["create_order"].get("total_display") or "").strip()
            total_part = f" (Total: *{total_hint}*)" if total_hint else ""
            reply_text = (
                f"Perfeito, pagamento em *Dinheiro*{total_part}! 💵\n\n"
                "Antes de enviar para o preparo, *precisa de troco para quanto?* "
                "(Se não precisar, é só responder *não* ou *sem troco*!)"
            )

    # 6b. Se a IA confirmou um pedido completo e a loja estiver ABERTA, cria na tabela Order automaticamente!
    if company.effective_is_open and isinstance(order_data, dict) and order_data.get("items_text"):
        new_order = Order(
            company_id=company.id,
            customer_name=str(order_data.get("customer_name") or conv.customer_name or "Cliente WhatsApp")[:100],
            customer_phone=clean_phone,
            source="whatsapp",
            delivery_type=str(order_data.get("delivery_type") or "Entrega")[:30],
            address=str(order_data.get("address") or "")[:250],
            payment_method=str(order_data.get("payment_method") or "Pix")[:40],
            items_text=str(order_data.get("items_text")),
            total_display=str(order_data.get("total_display") or "")[:40],
            status="novo",
        )
        db.add(new_order)
        await db.flush()
        created_order_out = {
            "id": new_order.id,
            "customer_name": new_order.customer_name,
            "customer_phone": new_order.customer_phone,
            "delivery_type": new_order.delivery_type,
            "address": new_order.address,
            "payment_method": new_order.payment_method,
            "items_text": new_order.items_text,
            "total_display": new_order.total_display,
            "status": new_order.status,
            "source": new_order.source,
        }
        if f"#{new_order.id}" not in reply_text:
            reply_text = f"{reply_text}\n\n🧾 *Número do pedido:* #{new_order.id}"

    # 6c. No modo Clínica ou Oficina/Agenda, se a IA confirmou um agendamento, valida conflito e grava em Appointment!
    appt_data = ai_result.get("create_appointment")
    if is_booking_mode and isinstance(appt_data, dict) and appt_data.get("appointment_date") and appt_data.get("appointment_time"):
        a_date = str(appt_data.get("appointment_date") or "").strip()[:10]
        a_time = str(appt_data.get("appointment_time") or "").strip()[:5]
        a_prof = str(appt_data.get("professional_name") or "").strip()[:120]
        booked = await _find_booked_times(db, company.id, a_date, a_prof)
        if a_time in booked:
            reply_text = (
                f"Ops! O horário das *{a_time}* no dia *{a_date}* acabou de ser preenchido na nossa agenda. "
                "Qual outro horário livre fica melhor para você?"
            )
        else:
            # Procura se o cliente/paciente enviou alguma foto recente nesta conversa para anexar automaticamente
            recent_photo_url = uploaded_image_url
            if not recent_photo_url:
                import re as _re
                for pm in reversed(previous_messages[-10:]):
                    if pm.sender == "user" and pm.message_type == "image":
                        u_match = _re.search(r"(https?://\S+|/uploads/\S+)", pm.text or "")
                        if u_match:
                            recent_photo_url = u_match.group(1).rstrip(").,")
                            break

            default_name = "Cliente WhatsApp" if btype in ("workshop", "salon") else "Paciente WhatsApp"
            default_service = "Corte / Serviço" if btype == "salon" else ("Avaliação / Serviço" if btype == "workshop" else "Consulta")
            default_plan = "Atendimento Normal" if btype == "salon" else ("Não informado" if btype == "workshop" else "Particular")
            new_appt = Appointment(
                company_id=company.id,
                patient_name=str(appt_data.get("patient_name") or conv.customer_name or default_name)[:120],
                patient_phone=clean_phone,
                service_title=str(appt_data.get("service_title") or default_service)[:150],
                professional_name=a_prof,
                appointment_date=a_date,
                appointment_time=a_time,
                insurance_plan=str(appt_data.get("insurance_plan") or default_plan)[:80],
                notes=str(appt_data.get("notes") or "")[:400],
                attachment_url=recent_photo_url[:400],
                source="whatsapp",
                status="agendado",
            )
            db.add(new_appt)
            await db.flush()
            created_appointment_out = {
                "id": new_appt.id,
                "patient_name": new_appt.patient_name,
                "service_title": new_appt.service_title,
                "professional_name": new_appt.professional_name,
                "appointment_date": new_appt.appointment_date,
                "appointment_time": new_appt.appointment_time,
                "insurance_plan": new_appt.insurance_plan,
                "status": new_appt.status,
            }
            date_br = "/".join(reversed(a_date.split("-"))) if "-" in a_date else a_date
            if f"#{new_appt.id}" not in reply_text:
                reply_text = f"{reply_text}\n\n📅 *Agendamento confirmado:* #{new_appt.id} • {date_br} às {a_time}"

    # 7. Se a IA detectou necessidade de atendente humano, pausa automaticamente!
    if ai_result.get("handoff_to_human"):
        pause_mins = max(1, int(company.whatsapp_pause_minutes or 30))
        conv.ai_paused_until = _utcnow() + timedelta(minutes=pause_mins)

    # 8. Envia resposta pelo provedor da empresa e salva no histórico
    _remember_ai_text(company.id, clean_phone, reply_text)
    delivery_res = await whatsapp_service.send_text(company, clean_phone, reply_text, instance_override=reply_instance)

    # 8b. Se configurado na empresa, envia também nota de voz (áudio neural PT-BR)
    audio_mode = (getattr(company, "whatsapp_audio_reply_mode", "never") or "never").strip().lower()
    should_send_audio = bool(reply_text) and (
        audio_mode == "always" or (audio_mode == "when_audio" and bool(audio_bytes))
    )
    audio_delivery = None
    if should_send_audio:
        try:
            mp3_bytes = await synthesize_speech_mp3(reply_text)
            if mp3_bytes:
                _remember_ai_audio(company.id, clean_phone)
                audio_delivery = await whatsapp_service.send_audio(
                    company, clean_phone, mp3_bytes, instance_override=reply_instance
                )
        except Exception as err:
            audio_delivery = {"sent": False, "detail": str(err)}

    if reply_text:
        db.add(
            WhatsAppMessage(
                conversation_id=conv.id,
                sender="assistant",
                message_type="text",
                text=reply_text,
            )
        )
    conv.updated_at = _utcnow()
    await db.commit()

    return {
        "handled": True,
        "conversation_id": conv.id,
        "reply": reply_text,
        "transcript": transcript,
        "handoff_to_human": bool(ai_result.get("handoff_to_human", False)),
        "ai_paused": _is_paused(conv),
        "created_order": created_order_out,
        "created_appointment": created_appointment_out,
        "created_lead": created_lead_out,
        "delivery": delivery_res,
        "audio_delivery": audio_delivery,
    }


# ==============================================================================
# CANAL OFICIAL DA PLATAFORMA (AYLA NO WHATSAPP DA CIBERCOSMOS IA)
# ==============================================================================

@router.post("/whatsapp/platform/ensure")
async def ensure_platform_ayla_channel(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Garante o canal interno oficial da Ayla (CiberCosmos IA) para conectar QR Code no painel Super Admin."""
    if current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito ao Super Admin.")

    res = await db.execute(select(Company).where(Company.slug == PLATFORM_AYLA_SLUG))
    company = res.scalar_one_or_none()

    # Procura credenciais da Evolution API já configuradas em alguma loja para pré-preencher automaticamente!
    evo_url = (os.getenv("EVOLUTION_API_URL", "") or "").strip()
    evo_key = (os.getenv("EVOLUTION_API_KEY", "") or "").strip()
    if not evo_url or not evo_key:
        existing_evo = await db.execute(
            select(Company)
            .where(Company.whatsapp_evolution_url != "")
            .order_by(desc(Company.id))
        )
        donor = existing_evo.scalars().first()
        if donor:
            if not evo_url:
                evo_url = (donor.whatsapp_evolution_url or "").strip()
            if not evo_key:
                evo_key = (donor.whatsapp_evolution_key or "").strip()

    if not company:
        company = Company(
            slug=PLATFORM_AYLA_SLUG,
            name="✨ CiberCosmos IA — Atendente Ayla (Oficial)",
            tagline="Site Próprio, Cardápio Digital, Agenda Online e IA 24h no WhatsApp",
            business_type=PLATFORM_BUSINESS_TYPE,
            primary_color="emerald",
            theme_mode="dark",
            is_open=True,
            subscription_status="active",
            whatsapp_enabled=True,
            whatsapp_provider="evolution" if evo_url else "simulator",
            whatsapp_instance=PLATFORM_AYLA_SLUG,
            whatsapp_evolution_url=evo_url,
            whatsapp_evolution_key=evo_key,
            whatsapp_call_auto_reply=(
                "Olá! Aqui é a Ayla da CiberCosmos IA. Não atendemos ligações por este número, "
                "mas pode mandar um texto ou áudio que eu te explico tudo sobre nossos sites, app e IA 24h em segundos!"
            ),
        )
        db.add(company)
        await db.commit()
        await db.refresh(company)
    else:
        changed = False
        if company.business_type != PLATFORM_BUSINESS_TYPE:
            company.business_type = PLATFORM_BUSINESS_TYPE
            changed = True
        if evo_url and not (company.whatsapp_evolution_url or "").strip():
            company.whatsapp_evolution_url = evo_url
            if (company.whatsapp_provider or "simulator") == "simulator":
                company.whatsapp_provider = "evolution"
            changed = True
        if evo_key and not (company.whatsapp_evolution_key or "").strip():
            company.whatsapp_evolution_key = evo_key
            changed = True
        if changed:
            await db.commit()
            await db.refresh(company)

    return {
        "slug": company.slug,
        "name": company.name,
        "business_type": company.business_type,
        "has_evolution_prefill": bool((company.whatsapp_evolution_url or "").strip()),
    }


# ==============================================================================
# ROTAS ADMINISTRATIVAS (AUTENTICADAS POR EMPRESA / MULTI-TENANT)
# ==============================================================================

def _serialize_whatsapp_config(company: Company, is_admin: bool) -> WhatsAppConfigOut:
    """Retorna configurações do WhatsApp ocultando credenciais de servidor para usuários não-admin."""
    return WhatsAppConfigOut(
        whatsapp_enabled=bool(company.whatsapp_enabled),
        whatsapp_provider=company.whatsapp_provider or "simulator",
        whatsapp_instance=company.whatsapp_instance or company.slug,
        whatsapp_instance_2=(getattr(company, "whatsapp_instance_2", "") or ""),
        whatsapp_evolution_url=(company.whatsapp_evolution_url or "") if is_admin else "",
        whatsapp_evolution_key=(company.whatsapp_evolution_key or "") if is_admin else "",
        whatsapp_phone_number_id=(company.whatsapp_phone_number_id or "") if is_admin else "",
        whatsapp_access_token=(company.whatsapp_access_token or "") if is_admin else "",
        whatsapp_verify_token=(company.whatsapp_verify_token or f"omnisite-{company.slug}") if is_admin else "",
        whatsapp_pause_minutes=int(company.whatsapp_pause_minutes or 30),
        whatsapp_audio_reply_mode=getattr(company, "whatsapp_audio_reply_mode", "never") or "never",
        whatsapp_call_auto_reply=company.whatsapp_call_auto_reply or "",
        evolution_webhook_path=f"/api/whatsapp/webhook/evolution/{quote(company.slug, safe='')}" if is_admin else "",
        cloud_webhook_path=f"/api/whatsapp/webhook/cloud/{quote(company.slug, safe='')}" if is_admin else "",
    )


@router.get("/companies/{slug}/whatsapp/config", response_model=WhatsAppConfigOut)
async def get_whatsapp_config(
    slug: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)
    return _serialize_whatsapp_config(company, is_admin=(current_user.role == "admin"))


@router.put("/companies/{slug}/whatsapp/config", response_model=WhatsAppConfigOut)
async def update_whatsapp_config(
    slug: str,
    payload: WhatsAppConfigUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)
    is_admin = current_user.role == "admin"

    # Configurações técnicas de servidor/provedor só podem ser alteradas pelo admin da plataforma
    if is_admin:
        if payload.whatsapp_provider is not None:
            prov = payload.whatsapp_provider.strip().lower()
            if prov not in VALID_PROVIDERS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Provedor inválido. Use um de: {', '.join(sorted(VALID_PROVIDERS))}.",
                )
            company.whatsapp_provider = prov
        if payload.whatsapp_instance is not None:
            company.whatsapp_instance = payload.whatsapp_instance.strip()
        if payload.whatsapp_instance_2 is not None:
            company.whatsapp_instance_2 = payload.whatsapp_instance_2.strip()
        if payload.whatsapp_evolution_url is not None:
            company.whatsapp_evolution_url = payload.whatsapp_evolution_url.strip()
        if payload.whatsapp_evolution_key is not None:
            company.whatsapp_evolution_key = payload.whatsapp_evolution_key.strip()
        if payload.whatsapp_phone_number_id is not None:
            company.whatsapp_phone_number_id = payload.whatsapp_phone_number_id.strip()
        if payload.whatsapp_access_token is not None:
            company.whatsapp_access_token = payload.whatsapp_access_token.strip()
        if payload.whatsapp_verify_token is not None:
            company.whatsapp_verify_token = payload.whatsapp_verify_token.strip()

    # Preferências operacionais que o dono da loja pode gerenciar livremente
    if payload.whatsapp_enabled is not None:
        company.whatsapp_enabled = payload.whatsapp_enabled
    if payload.whatsapp_pause_minutes is not None:
        company.whatsapp_pause_minutes = max(1, min(1440, int(payload.whatsapp_pause_minutes)))
    if payload.whatsapp_audio_reply_mode is not None:
        mode = payload.whatsapp_audio_reply_mode.strip().lower()
        if mode in {"never", "when_audio", "always"}:
            company.whatsapp_audio_reply_mode = mode
    if payload.whatsapp_call_auto_reply is not None:
        company.whatsapp_call_auto_reply = payload.whatsapp_call_auto_reply.strip()

    await db.commit()
    await db.refresh(company)

    return _serialize_whatsapp_config(company, is_admin=is_admin)


@router.get("/companies/{slug}/whatsapp/status")
async def get_whatsapp_status(
    slug: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)
    status_data = await whatsapp_service.get_connection_status(company)
    status_data["whatsapp_enabled"] = bool(company.whatsapp_enabled)
    inst2 = (getattr(company, "whatsapp_instance_2", "") or "").strip()
    if (company.whatsapp_provider or "").strip().lower() == "evolution" and inst2:
        status_data["secondary"] = await whatsapp_service.get_connection_status(
            company, instance_override=inst2
        )
        status_data["secondary"]["instance"] = inst2
    else:
        status_data["secondary"] = None
    return status_data


@router.post("/companies/{slug}/whatsapp/evolution/qrcode")
async def generate_evolution_qrcode(
    slug: str,
    request: Request,
    slot: int = Query(default=1, ge=1, le=2),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)
    public_base = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    if not public_base:
        public_base = str(request.base_url).rstrip("/")
        forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
        if forwarded_proto == "https" and public_base.startswith("http://"):
            public_base = "https://" + public_base[len("http://"):]
    webhook_url = f"{public_base}/api/whatsapp/webhook/evolution/{quote(company.slug, safe='')}"

    instance_override = ""
    if slot == 2:
        inst2 = (getattr(company, "whatsapp_instance_2", "") or "").strip()
        if not inst2:
            _, _, primary_clean = whatsapp_service._evolution_config(company)
            inst2 = f"{primary_clean or 'loja'}-2"
            company.whatsapp_instance_2 = inst2
            await db.commit()
        instance_override = inst2

    qr_res = await whatsapp_service.connect_evolution_qr(
        company,
        webhook_url=webhook_url,
        instance_override=instance_override,
    )
    qr_res["slot"] = slot
    return qr_res


@router.get("/companies/{slug}/whatsapp/conversations", response_model=List[WhatsAppConversationOut])
async def list_whatsapp_conversations(
    slug: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    res = await db.execute(
        select(WhatsAppConversation)
        .where(WhatsAppConversation.company_id == company.id)
        .order_by(desc(WhatsAppConversation.updated_at))
        .limit(50)
    )
    conversations = res.scalars().all()
    output: list[WhatsAppConversationOut] = []
    for conv in conversations:
        msgs = conv.messages or []
        last_text = msgs[-1].text if msgs else ""
        output.append(
            WhatsAppConversationOut(
                id=conv.id,
                company_id=conv.company_id,
                customer_phone=conv.customer_phone,
                customer_name=conv.customer_name or conv.customer_phone,
                is_ai_paused=_is_paused(conv),
                ai_paused_until=conv.ai_paused_until,
                updated_at=conv.updated_at,
                last_message=last_text[:120],
                message_count=len(msgs),
            )
        )
    return output


@router.get(
    "/companies/{slug}/whatsapp/conversations/{conversation_id}/messages",
    response_model=List[WhatsAppMessageOut],
)
async def get_whatsapp_conversation_messages(
    slug: str,
    conversation_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    res = await db.execute(
        select(WhatsAppConversation).where(
            WhatsAppConversation.id == conversation_id,
            WhatsAppConversation.company_id == company.id,
        )
    )
    conv = res.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversa não encontrada.")
    return conv.messages


@router.post("/companies/{slug}/whatsapp/conversations/{conversation_id}/pause")
async def toggle_conversation_pause(
    slug: str,
    conversation_id: int,
    payload: WhatsAppPauseRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    res = await db.execute(
        select(WhatsAppConversation).where(
            WhatsAppConversation.id == conversation_id,
            WhatsAppConversation.company_id == company.id,
        )
    )
    conv = res.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversa não encontrada.")

    if payload.paused:
        minutes = max(1, int(payload.minutes or company.whatsapp_pause_minutes or 30))
        conv.ai_paused_until = _utcnow() + timedelta(minutes=minutes)
    else:
        conv.ai_paused_until = None

    conv.updated_at = _utcnow()
    await db.commit()
    return {
        "conversation_id": conv.id,
        "is_ai_paused": _is_paused(conv),
        "ai_paused_until": conv.ai_paused_until,
    }


@router.post("/companies/{slug}/whatsapp/conversations/{conversation_id}/resume-and-continue")
async def resume_ai_and_continue_order(
    slug: str,
    conversation_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Despausa a IA imediatamente E faz a IA ler o histórico (incluindo o que o atendente humano
    acabou de responder) para continuar o atendimento / fechar e enviar o pedido para o painel.
    """
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    res = await db.execute(
        select(WhatsAppConversation).where(
            WhatsAppConversation.id == conversation_id,
            WhatsAppConversation.company_id == company.id,
        )
    )
    conv = res.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversa não encontrada.")

    # 1. Despausa imediatamente sem esperar os 30 minutos
    conv.ai_paused_until = None

    hist_res = await db.execute(
        select(WhatsAppMessage)
        .where(WhatsAppMessage.conversation_id == conv.id)
        .order_by(WhatsAppMessage.id)
    )
    history_msgs = list(hist_res.scalars().all())

    btype = (getattr(company, "business_type", "delivery") or "delivery").strip().lower()
    is_booking_mode = btype in ("clinic", "workshop", "salon")
    top_items = [] if is_booking_mode else await fetch_top_selling_items(db, company.id, limit=5)
    open_orders = 0 if is_booking_mode else await count_open_orders(db, company.id)
    effective_time = "" if is_booking_mode else resolve_delivery_time(company, open_orders)
    last_order = None if is_booking_mode else await fetch_customer_last_order(db, company.id, conv.customer_phone)
    upcoming_schedule = await build_upcoming_schedule_context(db, company) if is_booking_mode else ""
    full_context = build_company_context(
        company,
        top_items=top_items,
        effective_delivery_time=effective_time,
        customer_last_order=last_order,
        upcoming_schedule=upcoming_schedule,
    )

    continuation_instruction = (
        "[INSTRUÇÃO INTERNA DO SISTEMA — NÃO REPETIR PARA O CLIENTE]: "
        "O Atendente Humano acabou de responder a dúvida do cliente no histórico acima e devolveu o atendimento para você. "
        "Respeite exatamente o que o Atendente Humano informou ou combinou "
        "e continue a conversa de forma natural para finalizar o atendimento."
    )

    ai_result = await ai_service.generate_whatsapp_reply(
        company_name=company.name,
        company_rules=full_context,
        user_message=continuation_instruction,
        history=history_msgs,
        customer_name=conv.customer_name or "",
        business_type=getattr(company, "business_type", "delivery") or "delivery",
    )

    reply_text = ai_result.get("reply") or ""
    created_order_out = None
    created_appointment_out = None
    order_data = ai_result.get("create_order")
    if company.effective_is_open and isinstance(order_data, dict) and order_data.get("items_text"):
        new_order = Order(
            company_id=company.id,
            customer_name=str(order_data.get("customer_name") or conv.customer_name or "Cliente WhatsApp")[:100],
            customer_phone=conv.customer_phone,
            source="whatsapp",
            delivery_type=str(order_data.get("delivery_type") or "Entrega")[:30],
            address=str(order_data.get("address") or "")[:250],
            payment_method=str(order_data.get("payment_method") or "Pix")[:40],
            items_text=str(order_data.get("items_text")),
            total_display=str(order_data.get("total_display") or "")[:40],
            status="novo",
        )
        db.add(new_order)
        await db.flush()
        created_order_out = {
            "id": new_order.id,
            "customer_name": new_order.customer_name,
            "customer_phone": new_order.customer_phone,
            "delivery_type": new_order.delivery_type,
            "address": new_order.address,
            "payment_method": new_order.payment_method,
            "items_text": new_order.items_text,
            "total_display": new_order.total_display,
            "status": new_order.status,
            "source": new_order.source,
        }
        if f"#{new_order.id}" not in reply_text:
            reply_text = f"{reply_text}\n\n🧾 *Número do pedido:* #{new_order.id}"

    # 6c. No modo Clínica/Oficina, se a IA confirmou um agendamento, valida conflito e grava em Appointment!
    appt_data = ai_result.get("create_appointment")
    if is_booking_mode and isinstance(appt_data, dict) and appt_data.get("appointment_date") and appt_data.get("appointment_time"):
        a_date = str(appt_data.get("appointment_date") or "").strip()[:10]
        a_time = str(appt_data.get("appointment_time") or "").strip()[:5]
        a_prof = str(appt_data.get("professional_name") or "").strip()[:120]
        booked = await _find_booked_times(db, company.id, a_date, a_prof)
        if a_time in booked:
            reply_text = (
                f"Ops! O horário das *{a_time}* no dia *{a_date}* acabou de ser preenchido na nossa agenda. "
                "Qual outro horário livre fica melhor para você?"
            )
        else:
            default_name = "Cliente WhatsApp" if btype in ("workshop", "salon") else "Paciente WhatsApp"
            default_service = "Corte / Serviço" if btype == "salon" else ("Avaliação / Serviço" if btype == "workshop" else "Consulta")
            default_plan = "Atendimento Normal" if btype == "salon" else ("Não informado" if btype == "workshop" else "Particular")
            new_appt = Appointment(
                company_id=company.id,
                patient_name=str(appt_data.get("patient_name") or conv.customer_name or default_name)[:120],
                patient_phone=conv.customer_phone,
                service_title=str(appt_data.get("service_title") or default_service)[:150],
                professional_name=a_prof,
                appointment_date=a_date,
                appointment_time=a_time,
                insurance_plan=str(appt_data.get("insurance_plan") or default_plan)[:80],
                notes=str(appt_data.get("notes") or "")[:400],
                source="whatsapp",
                status="agendado",
            )
            db.add(new_appt)
            await db.flush()
            created_appointment_out = {
                "id": new_appt.id,
                "patient_name": new_appt.patient_name,
                "service_title": new_appt.service_title,
                "professional_name": new_appt.professional_name,
                "appointment_date": new_appt.appointment_date,
                "appointment_time": new_appt.appointment_time,
                "insurance_plan": new_appt.insurance_plan,
                "status": new_appt.status,
            }
            date_br = "/".join(reversed(a_date.split("-"))) if "-" in a_date else a_date
            if f"#{new_appt.id}" not in reply_text:
                reply_text = f"{reply_text}\n\n📅 *Agendamento confirmado:* #{new_appt.id} • {date_br} às {a_time}"

    delivery_res = {"sent": False}
    if reply_text:
        _remember_ai_text(company.id, conv.customer_phone, reply_text)
        delivery_res = await whatsapp_service.send_text(
            company,
            conv.customer_phone,
            reply_text,
            instance_override=getattr(conv, "whatsapp_instance", "") or "",
        )
        db.add(
            WhatsAppMessage(
                conversation_id=conv.id,
                sender="assistant",
                message_type="text",
                text=reply_text,
            )
        )

    conv.updated_at = _utcnow()
    await db.commit()
    return {
        "resumed": True,
        "conversation_id": conv.id,
        "is_ai_paused": False,
        "reply": reply_text,
        "created_order": created_order_out,
        "created_appointment": created_appointment_out,
        "delivery": delivery_res,
    }


@router.post("/companies/{slug}/whatsapp/conversations/{conversation_id}/reply")
async def send_manual_human_reply(
    slug: str,
    conversation_id: int,
    payload: WhatsAppManualReplyRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Dono responde manualmente pelo painel — envia no WhatsApp e pausa a IA automaticamente."""
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    res = await db.execute(
        select(WhatsAppConversation).where(
            WhatsAppConversation.id == conversation_id,
            WhatsAppConversation.company_id == company.id,
        )
    )
    conv = res.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversa não encontrada.")

    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mensagem não pode ser vazia.")

    delivery = await whatsapp_service.send_text(
        company,
        conv.customer_phone,
        text,
        instance_override=getattr(conv, "whatsapp_instance", "") or "",
    )
    pause_mins = max(1, int(company.whatsapp_pause_minutes or 30))
    conv.ai_paused_until = _utcnow() + timedelta(minutes=pause_mins)
    conv.updated_at = _utcnow()

    msg = WhatsAppMessage(
        conversation_id=conv.id,
        sender="human_agent",
        message_type="text",
        text=text,
    )
    db.add(msg)
    await db.commit()
    return {
        "sent": delivery.get("sent", False),
        "delivery": delivery,
        "is_ai_paused": True,
        "ai_paused_until": conv.ai_paused_until,
    }


@router.post("/companies/{slug}/whatsapp/simulate")
async def simulate_whatsapp_message(
    slug: str,
    payload: WhatsAppSimulateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Simula mensagem de texto, ligação ou localização GPS recebida no WhatsApp para testes."""
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    event_type = payload.event_type or "text"
    msg_text = payload.message
    if event_type == "location" and payload.latitude is not None and payload.longitude is not None:
        geo = await reverse_geocode(payload.latitude, payload.longitude)
        msg_text = format_location_message(geo)

    return await process_incoming_whatsapp_event(
        db=db,
        company=company,
        customer_phone=payload.customer_phone,
        customer_name=payload.customer_name,
        message_text=msg_text,
        event_type=event_type,
        enforce_enabled=False,
    )


@router.post("/companies/{slug}/whatsapp/simulate-audio")
async def simulate_whatsapp_audio(
    slug: str,
    file: UploadFile = File(...),
    customer_phone: str = Form("5565999990000"),
    customer_name: str = Form("Cliente Teste"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Simula o recebimento de um áudio (.ogg, .webm, .mp3, .wav) no WhatsApp."""
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Arquivo de áudio vazio.")
    if len(audio_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Áudio muito grande (máximo 10MB).")

    mime_type = (file.content_type or "audio/ogg").split(";")[0].strip()
    return await process_incoming_whatsapp_event(
        db=db,
        company=company,
        customer_phone=customer_phone,
        customer_name=customer_name,
        event_type="audio",
        audio_bytes=audio_bytes,
        audio_mime_type=mime_type,
        enforce_enabled=False,
    )


@router.post("/companies/{slug}/whatsapp/simulate-image")
async def simulate_whatsapp_image(
    slug: str,
    file: UploadFile = File(...),
    caption: str = Form(""),
    customer_phone: str = Form("5565999990000"),
    customer_name: str = Form("Cliente Teste"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Simula o recebimento de uma foto (ex: pedido médico / guia do SUS) no WhatsApp."""
    company = await _get_company_or_404(db, slug)
    _check_company_access(current_user, company)

    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Imagem vazia.")
    if len(image_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Imagem muito grande (máximo 10MB).")

    mime_type = (file.content_type or "image/jpeg").split(";")[0].strip()
    return await process_incoming_whatsapp_event(
        db=db,
        company=company,
        customer_phone=customer_phone,
        customer_name=customer_name,
        message_text=caption,
        event_type="image",
        image_bytes=image_bytes,
        image_mime_type=mime_type,
        enforce_enabled=False,
    )


# ==============================================================================
# WEBHOOKS PÚBLICOS (CHAMADOS PELA EVOLUTION API OU META CLOUD API)
# ==============================================================================

@router.post("/whatsapp/webhook/evolution/{slug}")
async def evolution_webhook(
    slug: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Recebe eventos da Evolution API (mensagens de texto, áudios, pausa humana e ligações)."""
    company = await _get_company_or_404(db, slug)
    body = await request.json()

    event = str(body.get("event") or "").lower()
    data = body.get("data") or {}
    incoming_instance = str(body.get("instance") or "").strip()

    # Evento de chamada de voz/vídeo no WhatsApp
    if "call" in event:
        caller = str(data.get("from") or data.get("chatId") or data.get("remoteJid") or "")
        if not caller or "@g.us" in caller:
            return {"ignored": True, "reason": "group_or_empty_caller"}
        return await process_incoming_whatsapp_event(
            db=db,
            company=company,
            customer_phone=caller,
            event_type="call",
            enforce_enabled=True,
            instance_override=incoming_instance,
        )

    # Ignora eventos que não são de mensagem (ex: qrcode.updated, connection.update, messages.update)
    if event and "messages.upsert" not in event and "messages_upsert" not in event:
        return {"ignored": True, "reason": f"event_{event}"}

    # Eventos de mensagem (MESSAGES_UPSERT)
    key = data.get("key") or {}
    raw_remote_jid = str(key.get("remoteJid") or "")
    raw_alt_jid = str(key.get("remoteJidAlt") or "")
    if raw_remote_jid.endswith("@lid") and raw_alt_jid and "@s.whatsapp.net" in raw_alt_jid:
        remote_jid = raw_alt_jid
    else:
        remote_jid = raw_remote_jid

    if not remote_jid or "@g.us" in remote_jid or remote_jid == "status@broadcast":
        return {"ignored": True, "reason": "group_or_broadcast"}

    message_obj = data.get("message") or {}
    text_body = (
        message_obj.get("conversation")
        or (message_obj.get("extendedTextMessage") or {}).get("text")
        or ""
    ).strip()

    # Se foi o próprio dono quem respondeu pelo celular -> pausa a IA automaticamente!
    # Mas primeiro ignora ecos de mensagens enviadas pela própria IA.
    if key.get("fromMe") is True:
        is_audio_echo = "audioMessage" in message_obj
        if _is_recent_ai_echo(company.id, remote_jid, text_body, is_audio=is_audio_echo):
            return {"ignored": True, "reason": "ai_own_message"}

        # Checa também no banco caso o servidor tenha mais de um worker
        if text_body:
            clean_from_me_phone = normalize_phone(remote_jid)
            conv_check_res = await db.execute(
                select(WhatsAppConversation).where(
                    WhatsAppConversation.company_id == company.id,
                    WhatsAppConversation.customer_phone == clean_from_me_phone,
                )
            )
            conv_check = conv_check_res.scalar_one_or_none()
            if conv_check:
                last_msg_res = await db.execute(
                    select(WhatsAppMessage)
                    .where(
                        WhatsAppMessage.conversation_id == conv_check.id,
                        WhatsAppMessage.sender == "assistant",
                    )
                    .order_by(desc(WhatsAppMessage.id))
                    .limit(1)
                )
                last_bot_msg = last_msg_res.scalar_one_or_none()
                if last_bot_msg and (last_bot_msg.text or "").strip() == text_body:
                    last_ts = _as_utc(last_bot_msg.created_at)
                    if last_ts and (_utcnow() - last_ts).total_seconds() <= 120:
                        return {"ignored": True, "reason": "ai_own_message_db"}

        conv = await get_or_create_conversation(db, company.id, remote_jid)
        pause_mins = max(1, int(company.whatsapp_pause_minutes or 30))
        conv.ai_paused_until = _utcnow() + timedelta(minutes=pause_mins)
        conv.updated_at = _utcnow()
        if text_body:
            db.add(
                WhatsAppMessage(
                    conversation_id=conv.id,
                    sender="human_agent",
                    message_type="text",
                    text=text_body,
                )
            )
        await db.commit()
        return {"handled": True, "human_takeover": True, "paused_minutes": pause_mins}

    push_name = str(data.get("pushName") or "")

    # Mensagem de localização GPS (pino do WhatsApp)
    loc_msg = message_obj.get("locationMessage") or message_obj.get("liveLocationMessage")
    if isinstance(loc_msg, dict) and loc_msg.get("degreesLatitude") is not None and loc_msg.get("degreesLongitude") is not None:
        lat = float(loc_msg["degreesLatitude"])
        lng = float(loc_msg["degreesLongitude"])
        geo = await reverse_geocode(lat, lng)
        loc_text = format_location_message(
            geo,
            label_name=loc_msg.get("name"),
            label_address=loc_msg.get("address"),
        )
        return await process_incoming_whatsapp_event(
            db=db,
            company=company,
            customer_phone=remote_jid,
            customer_name=push_name,
            message_text=loc_text,
            event_type="location",
            enforce_enabled=True,
            instance_override=incoming_instance,
        )

    # Mensagem de áudio (PTT / voice note)
    if "audioMessage" in message_obj:
        audio_bytes, mime_type = await whatsapp_service.download_evolution_audio(
            company, data, instance_override=incoming_instance
        )
        return await process_incoming_whatsapp_event(
            db=db,
            company=company,
            customer_phone=remote_jid,
            customer_name=push_name,
            event_type="audio",
            audio_bytes=audio_bytes,
            audio_mime_type=mime_type,
            enforce_enabled=True,
            instance_override=incoming_instance,
        )

    # Mensagem de imagem (ex: foto de pedido médico / guia de exames do SUS)
    if "imageMessage" in message_obj:
        img_bytes, mime_type = await whatsapp_service.download_evolution_image(
            company, data, instance_override=incoming_instance
        )
        caption = str((message_obj.get("imageMessage") or {}).get("caption") or "").strip()
        if img_bytes:
            return await process_incoming_whatsapp_event(
                db=db,
                company=company,
                customer_phone=remote_jid,
                customer_name=push_name,
                message_text=caption,
                event_type="image",
                image_bytes=img_bytes,
                image_mime_type=mime_type,
                enforce_enabled=True,
                instance_override=incoming_instance,
            )

    if not text_body:
        return {"ignored": True, "reason": "unsupported_message_type"}

    return await process_incoming_whatsapp_event(
        db=db,
        company=company,
        customer_phone=remote_jid,
        customer_name=push_name,
        message_text=text_body,
        event_type="text",
        enforce_enabled=True,
        instance_override=incoming_instance,
    )


@router.get("/whatsapp/webhook/cloud/{slug}")
async def cloud_api_verify_webhook(
    slug: str,
    hub_mode: str = Query("", alias="hub.mode"),
    hub_verify_token: str = Query("", alias="hub.verify_token"),
    hub_challenge: str = Query("", alias="hub.challenge"),
    db: AsyncSession = Depends(get_db),
):
    """Verificação oficial de Webhook exigida pela Meta WhatsApp Cloud API."""
    company = await _get_company_or_404(db, slug)
    expected_token = (company.whatsapp_verify_token or f"omnisite-{company.slug}").strip()
    if hub_mode == "subscribe" and hub_verify_token == expected_token:
        return PlainTextResponse(content=hub_challenge, status_code=200)
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Verify token inválido.")


@router.post("/whatsapp/webhook/cloud/{slug}")
async def cloud_api_webhook(
    slug: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Recebe mensagens oficiais (texto e áudio) da Meta WhatsApp Cloud API."""
    company = await _get_company_or_404(db, slug)
    body = await request.json()

    results = []
    for entry in body.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            contacts = value.get("contacts") or []
            contact_name = ""
            if contacts:
                contact_name = (contacts[0].get("profile") or {}).get("name") or ""

            for msg in value.get("messages") or []:
                sender_phone = str(msg.get("from") or "")
                msg_type = str(msg.get("type") or "")

                if msg_type == "text":
                    text_body = ((msg.get("text") or {}).get("body") or "").strip()
                    if text_body:
                        res = await process_incoming_whatsapp_event(
                            db=db,
                            company=company,
                            customer_phone=sender_phone,
                            customer_name=contact_name,
                            message_text=text_body,
                            event_type="text",
                            enforce_enabled=True,
                        )
                        results.append(res)
                elif msg_type == "location":
                    loc_obj = msg.get("location") or {}
                    if loc_obj.get("latitude") is not None and loc_obj.get("longitude") is not None:
                        lat = float(loc_obj["latitude"])
                        lng = float(loc_obj["longitude"])
                        geo = await reverse_geocode(lat, lng)
                        loc_text = format_location_message(
                            geo,
                            label_name=loc_obj.get("name"),
                            label_address=loc_obj.get("address"),
                        )
                        res = await process_incoming_whatsapp_event(
                            db=db,
                            company=company,
                            customer_phone=sender_phone,
                            customer_name=contact_name,
                            message_text=loc_text,
                            event_type="location",
                            enforce_enabled=True,
                        )
                        results.append(res)
                elif msg_type == "audio":
                    audio_obj = msg.get("audio") or {}
                    media_id = str(audio_obj.get("id") or "")
                    mime_type = str(audio_obj.get("mime_type") or "audio/ogg")
                    audio_bytes, resolved_mime = await whatsapp_service.download_cloud_audio(
                        company, media_id, default_mime=mime_type
                    )
                    res = await process_incoming_whatsapp_event(
                        db=db,
                        company=company,
                        customer_phone=sender_phone,
                        customer_name=contact_name,
                        event_type="audio",
                        audio_bytes=audio_bytes,
                        audio_mime_type=resolved_mime,
                        enforce_enabled=True,
                    )
                    results.append(res)

    return {"processed": len(results), "results": results}
