from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import os
import re
import unicodedata
from urllib.parse import quote
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import delete as sql_delete, desc, select, update as sql_update
from typing import List

from app.database import get_db
from app.models import Appointment, Company, Order, Service, User, WhatsAppConversation, WhatsAppMessage
from app.schemas import (
    CompanySchema,
    CompanyAdminSchema,
    CompanyCreate,
    CompanyUpdate,
    CouponValidateRequest,
    CouponValidateResponse,
    SubscriptionActionRequest,
)
from app.routers.auth import get_current_user, require_admin
from app.routers.upload import save_media_bytes
from app.services.ai_service import ai_service, count_open_orders, resolve_delivery_time

router = APIRouter(prefix="/companies", tags=["Empresas Multi-tenant"])


def _serialize_options(options) -> str:
    cleaned = [
        {
            "name": opt.name.strip(),
            "price": (opt.price or "").strip(),
            "description": (opt.description or "").strip(),
        }
        for opt in (options or [])
        if opt.name and opt.name.strip()
    ]
    return json.dumps(cleaned, ensure_ascii=False)


def _serialize_delivery_zones(zones) -> str:
    cleaned = [
        {
            "name": z.name.strip(),
            "fee": (z.fee or "").strip(),
        }
        for z in (zones or [])
        if z.name and z.name.strip()
    ]
    return json.dumps(cleaned, ensure_ascii=False)


def _serialize_coupons(coupons) -> str:
    cleaned = []
    seen = set()
    for c in (coupons or []):
        code = (c.code or "").strip().upper().replace(" ", "")
        if not code or code in seen:
            continue
        seen.add(code)
        dtype = "fixed" if c.discount_type == "fixed" else "percent"
        val = max(0.0, float(c.value or 0.0))
        min_ord = max(0.0, float(c.min_order or 0.0))
        cleaned.append(
            {
                "code": code,
                "discount_type": dtype,
                "value": val,
                "min_order": min_ord,
                "is_active": bool(c.is_active),
            }
        )
    return json.dumps(cleaned, ensure_ascii=False)


def _serialize_auto_hours_schedule(schedule) -> str:
    valid_days = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
    cleaned = {}
    if isinstance(schedule, dict):
        for day_key in valid_days:
            cfg = schedule.get(day_key)
            if cfg is None:
                continue
            if hasattr(cfg, "model_dump"):
                cfg = cfg.model_dump()
            elif hasattr(cfg, "dict"):
                cfg = cfg.dict()
            if isinstance(cfg, dict):
                cleaned[day_key] = {
                    "enabled": bool(cfg.get("enabled", False)),
                    "open": str(cfg.get("open") or "18:00").strip()[:5],
                    "close": str(cfg.get("close") or "22:40").strip()[:5],
                }
    return json.dumps(cleaned, ensure_ascii=False)


def _serialize_team_members(members) -> str:
    cleaned = []
    for m in (members or []):
        name = (m.name or "").strip()
        if not name:
            continue
        cleaned.append(
            {
                "name": name[:100],
                "specialty": (m.specialty or "").strip()[:100],
                "registration": (m.registration or "").strip()[:60],
                "schedule_note": (m.schedule_note or "").strip()[:100],
                "bio": (m.bio or "").strip()[:400],
                "photo_url": (m.photo_url or "").strip()[:300],
                "is_active": bool(m.is_active),
            }
        )
    return json.dumps(cleaned, ensure_ascii=False)


def _normalize_business_type(value: str) -> str:
    val = (value or "delivery").strip().lower()
    return val if val in ("delivery", "retail", "clinic", "workshop", "salon") else "delivery"


def _normalize_layout_style(value: str) -> str:
    val = (value or "classic").strip().lower()
    return val if val in ("classic", "hero_cover", "editorial", "compact_menu") else "classic"


def _serialize_promotions(promotions) -> str:
    cleaned = []
    for p in (promotions or []):
        title = (p.title or "").strip()
        if not title:
            continue
        cleaned.append(
            {
                "badge": (p.badge or "Promoção").strip() or "Promoção",
                "title": title,
                "description": (p.description or "").strip(),
                "original_price": (p.original_price or "").strip(),
                "price": (p.price or "").strip(),
                "image_url": (p.image_url or "").strip(),
                "is_active": bool(p.is_active),
            }
        )
    return json.dumps(cleaned, ensure_ascii=False)

@router.get("/", response_model=List[CompanySchema])
async def list_companies(db: AsyncSession = Depends(get_db)):
    """Lista todas as empresas cadastradas na plataforma (público para a vitrine)."""
    result = await db.execute(
        select(Company).where(Company.business_type != "platform", Company.slug != "cibercosmos-ia")
    )
    return result.scalars().all()


@router.post("/import-menu-image")
async def import_menu_from_image(
    file: UploadFile = File(...),
    default_category: str = Form(""),
    _: User = Depends(get_current_user),
):
    """Lê uma foto de cardápio com Gemini Vision e devolve os itens prontos para revisão no Admin."""
    content_type = (file.content_type or "image/jpeg").split(";")[0].strip().lower()
    if not content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Envie um arquivo de imagem válido (JPG, PNG ou WebP).",
        )
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Imagem vazia.")
    if len(image_bytes) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Imagem muito grande (máximo 10 MB).",
        )

    items = await ai_service.parse_menu_from_image(
        image_bytes=image_bytes,
        mime_type=content_type,
        default_category=default_category.strip(),
    )
    if not items:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Não foi possível identificar itens nessa foto. Tente uma imagem mais nítida e bem iluminada.",
        )
    return {"count": len(items), "items": items}

@router.get("/{slug}", response_model=CompanySchema)
async def get_company(slug: str, db: AsyncSession = Depends(get_db)):
    """Busca os dados de uma empresa específica pelo seu slug (público para a vitrine)."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()

    if not company:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Empresa com identificador '{slug}' não foi encontrada."
        )
    open_orders = await count_open_orders(db, company.id)
    company.effective_delivery_time = resolve_delivery_time(company, open_orders)
    return company

@router.get("/{slug}/admin", response_model=CompanyAdminSchema)
async def get_company_for_admin(
    slug: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retorna todos os dados da empresa (incluindo prompt da IA) para edição autenticada."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    open_orders = await count_open_orders(db, company.id)
    company.effective_delivery_time = resolve_delivery_time(company, open_orders)
    return company

@router.post("/", response_model=CompanySchema, status_code=status.HTTP_201_CREATED)
async def create_company(
    payload: CompanyCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_admin)
):
    """Cria uma nova empresa e seus serviços (somente Super Admin)."""
    existing = await db.execute(select(Company).where(Company.slug == payload.slug))
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Já existe uma empresa cadastrada com o identificador '{payload.slug}'."
        )

    new_company = Company(
        slug=payload.slug,
        name=payload.name,
        tagline=payload.tagline,
        business_type=_normalize_business_type(payload.business_type),
        primary_color=payload.primary_color,
        font_family=payload.font_family,
        theme_mode="dark" if (payload.theme_mode or "").strip().lower() == "dark" else "light",
        layout_style=_normalize_layout_style(payload.layout_style),
        section_title=payload.section_title,
        menu_note=payload.menu_note,
        logo_url=payload.logo_url,
        banner_url=payload.banner_url,
        video_url=payload.video_url,
        tv_ticker_text=(payload.tv_ticker_text or "").strip()[:600],
        ai_avatar_name=(payload.ai_avatar_name or "").strip()[:60],
        ai_avatar_url=(payload.ai_avatar_url or "").strip()[:300],
        ai_avatar_video_url=(payload.ai_avatar_video_url or "").strip()[:300],
        email=payload.email,
        phone=payload.phone,
        address=payload.address,
        hours=payload.hours,
        instagram_url=payload.instagram_url,
        maps_url=payload.maps_url,
        order_channel=payload.order_channel,
        pix_key=payload.pix_key,
        require_prepaid_pix_web=(
            payload.web_order_security_mode == "prepaid_pix"
            if payload.web_order_security_mode in ("none", "prepaid_pix", "confirm_all_whatsapp", "smart_shield")
            and payload.web_order_security_mode != "none"
            else bool(payload.require_prepaid_pix_web)
        ),
        web_order_security_mode=(
            payload.web_order_security_mode
            if payload.web_order_security_mode in ("none", "prepaid_pix", "confirm_all_whatsapp", "smart_shield")
            and payload.web_order_security_mode != "none"
            else ("prepaid_pix" if payload.require_prepaid_pix_web else "none")
        ),
        is_open=payload.is_open,
        closed_message=payload.closed_message,
        auto_hours_enabled=bool(payload.auto_hours_enabled),
        auto_hours_timezone=(payload.auto_hours_timezone or "America/Cuiaba").strip()[:50],
        auto_hours_schedule_json=_serialize_auto_hours_schedule(payload.auto_hours_schedule),
        delivery_fee_mode=payload.delivery_fee_mode,
        delivery_fee_fixed=payload.delivery_fee_fixed,
        delivery_zones_json=_serialize_delivery_zones(payload.delivery_zones),
        delivery_time_estimate=(payload.delivery_time_estimate or "").strip()[:40],
        delivery_time_default=(payload.delivery_time_default or "").strip()[:60],
        coupons_json=_serialize_coupons(payload.coupons),
        promotions_json=_serialize_promotions(payload.promotions),
        booking_slot_minutes=max(10, min(180, int(payload.booking_slot_minutes or 30))),
        insurance_plans=(payload.insurance_plans or "").strip()[:500],
        team_members_json=_serialize_team_members(payload.team_members),
        ai_prompt_context=payload.ai_prompt_context
    )

    for s in payload.services:
        new_company.services.append(
            Service(
                title=s.title,
                category=s.category,
                description=s.description,
                price=s.price,
                options_json=_serialize_options(s.options),
                image_url=s.image_url,
                is_available=s.is_available,
            )
        )

    db.add(new_company)
    await db.commit()
    await db.refresh(new_company)
    return new_company

@router.put("/{slug}", response_model=CompanySchema)
async def update_company(
    slug: str,
    payload: CompanyUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Atualiza dados, personalização visual e serviços da empresa."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso negado: você só pode editar a sua própria empresa."
        )

    if payload.name is not None:
        company.name = payload.name
    if payload.tagline is not None:
        company.tagline = payload.tagline
    if payload.business_type is not None and current_user.role == "admin":
        company.business_type = _normalize_business_type(payload.business_type)
    if payload.primary_color is not None:
        company.primary_color = payload.primary_color
    if payload.font_family is not None:
        company.font_family = payload.font_family
    if payload.theme_mode is not None:
        company.theme_mode = "dark" if payload.theme_mode.strip().lower() == "dark" else "light"
    if payload.layout_style is not None:
        company.layout_style = _normalize_layout_style(payload.layout_style)
    if payload.section_title is not None:
        company.section_title = payload.section_title
    if payload.menu_note is not None:
        company.menu_note = payload.menu_note
    if payload.logo_url is not None:
        company.logo_url = payload.logo_url
    if payload.banner_url is not None:
        company.banner_url = payload.banner_url
    if payload.video_url is not None:
        company.video_url = payload.video_url
    if payload.tv_ticker_text is not None:
        company.tv_ticker_text = payload.tv_ticker_text.strip()[:600]
    if current_user.role == "admin":
        if payload.ai_avatar_name is not None:
            company.ai_avatar_name = payload.ai_avatar_name.strip()[:60]
        if payload.ai_avatar_url is not None:
            company.ai_avatar_url = payload.ai_avatar_url.strip()[:300]
        if payload.ai_avatar_video_url is not None:
            company.ai_avatar_video_url = payload.ai_avatar_video_url.strip()[:300]
    if payload.email is not None:
        company.email = payload.email
    if payload.phone is not None:
        company.phone = payload.phone
    if payload.address is not None:
        company.address = payload.address
    if payload.hours is not None:
        company.hours = payload.hours
    if payload.instagram_url is not None:
        company.instagram_url = payload.instagram_url
    if payload.maps_url is not None:
        company.maps_url = payload.maps_url
    if payload.order_channel is not None:
        company.order_channel = payload.order_channel
    if payload.pix_key is not None:
        company.pix_key = payload.pix_key
    if payload.web_order_security_mode is not None:
        sec_mode = (payload.web_order_security_mode or "none").strip().lower()
        if sec_mode in ("none", "prepaid_pix", "confirm_all_whatsapp", "smart_shield"):
            company.web_order_security_mode = sec_mode
            company.require_prepaid_pix_web = sec_mode == "prepaid_pix"
    elif payload.require_prepaid_pix_web is not None:
        company.require_prepaid_pix_web = payload.require_prepaid_pix_web
        if payload.require_prepaid_pix_web:
            company.web_order_security_mode = "prepaid_pix"
        elif company.web_order_security_mode == "prepaid_pix":
            company.web_order_security_mode = "none"
    if payload.is_open is not None:
        company.is_open = payload.is_open
    if payload.closed_message is not None:
        company.closed_message = payload.closed_message
    if payload.auto_hours_enabled is not None:
        company.auto_hours_enabled = bool(payload.auto_hours_enabled)
    if payload.auto_hours_timezone is not None:
        company.auto_hours_timezone = (payload.auto_hours_timezone or "America/Cuiaba").strip()[:50]
    if payload.auto_hours_schedule is not None:
        company.auto_hours_schedule_json = _serialize_auto_hours_schedule(payload.auto_hours_schedule)
    if payload.delivery_fee_mode is not None:
        company.delivery_fee_mode = payload.delivery_fee_mode
    if payload.delivery_fee_fixed is not None:
        company.delivery_fee_fixed = payload.delivery_fee_fixed
    if payload.delivery_zones is not None:
        company.delivery_zones_json = _serialize_delivery_zones(payload.delivery_zones)
    if payload.delivery_time_estimate is not None:
        company.delivery_time_estimate = payload.delivery_time_estimate.strip()[:40]
    if payload.delivery_time_default is not None:
        company.delivery_time_default = payload.delivery_time_default.strip()[:60]
    if payload.coupons is not None:
        company.coupons_json = _serialize_coupons(payload.coupons)
    if payload.promotions is not None:
        company.promotions_json = _serialize_promotions(payload.promotions)
    if payload.booking_slot_minutes is not None:
        company.booking_slot_minutes = max(10, min(180, int(payload.booking_slot_minutes or 30)))
    if payload.insurance_plans is not None:
        company.insurance_plans = payload.insurance_plans.strip()[:500]
    if payload.team_members is not None:
        company.team_members_json = _serialize_team_members(payload.team_members)
    if payload.ai_prompt_context is not None:
        company.ai_prompt_context = payload.ai_prompt_context

    if payload.services is not None:
        company.services.clear()
        for s in payload.services:
            company.services.append(
                Service(
                    title=s.title,
                    category=s.category,
                    description=s.description,
                    price=s.price,
                    options_json=_serialize_options(s.options),
                    image_url=s.image_url,
                    is_available=s.is_available,
                )
            )

    await db.commit()
    await db.refresh(company)
    open_orders = await count_open_orders(db, company.id)
    company.effective_delivery_time = resolve_delivery_time(company, open_orders)
    return company

@router.delete("/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_company(
    slug: str,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_admin)
):
    """Remove uma empresa e todos os dados vinculados (usuários donos, pedidos, agenda e WhatsApp) com segurança no PostgreSQL."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    # Limpa registros filhos com chave estrangeira (obrigatório no PostgreSQL!)
    conv_ids_res = await db.execute(
        select(WhatsAppConversation.id).where(WhatsAppConversation.company_id == company.id)
    )
    conv_ids = list(conv_ids_res.scalars().all())
    if conv_ids:
        await db.execute(sql_delete(WhatsAppMessage).where(WhatsAppMessage.conversation_id.in_(conv_ids)))
        await db.execute(sql_delete(WhatsAppConversation).where(WhatsAppConversation.id.in_(conv_ids)))

    await db.execute(sql_delete(Appointment).where(Appointment.company_id == company.id))
    await db.execute(sql_delete(Order).where(Order.company_id == company.id))
    # Remove usuários donos daquela empresa (nunca apaga Super Admin!)
    await db.execute(
        sql_delete(User).where(User.company_id == company.id, User.role != "admin")
    )
    await db.execute(
        sql_update(User).where(User.company_id == company.id).values(company_id=None)
    )

    await db.delete(company)
    await db.commit()


@router.post("/{slug}/subscription", response_model=CompanySchema)
async def manage_company_subscription(
    slug: str,
    payload: SubscriptionActionRequest,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Gerencia teste grátis de 15 dias, renovação +30 dias, cortesia ou suspensão (somente Super-Admin)."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    action = (payload.action or "").strip().lower()
    now = datetime.now(timezone.utc)

    if action == "trial_15":
        company.subscription_status = "trial"
        company.subscription_expires_at = now + timedelta(days=15)
    elif action == "add_30":
        base = now
        if company.subscription_expires_at is not None:
            exp = company.subscription_expires_at
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp > now:
                base = exp
        company.subscription_status = "active"
        company.subscription_expires_at = base + timedelta(days=30)
    elif action == "set_unlimited":
        company.subscription_status = "active"
        company.subscription_expires_at = None
    elif action == "suspend":
        company.subscription_status = "suspended"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ação inválida. Use: trial_15, add_30, set_unlimited ou suspend.",
        )

    await db.commit()
    await db.refresh(company)
    open_orders = await count_open_orders(db, company.id)
    company.effective_delivery_time = resolve_delivery_time(company, open_orders)
    return company


@router.post("/{slug}/coupons/validate", response_model=CouponValidateResponse)
async def validate_coupon(
    slug: str,
    payload: CouponValidateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Valida um código de cupom de desconto no checkout público da loja."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    code = (payload.code or "").strip().upper().replace(" ", "")
    if not code:
        return CouponValidateResponse(valid=False, message="Informe um código de cupom.")

    match = next(
        (c for c in company.coupons if str(c.get("code", "")).upper() == code and c.get("is_active", True)),
        None,
    )
    if not match:
        return CouponValidateResponse(valid=False, message="Cupom inválido ou expirado.")

    subtotal = max(0.0, float(payload.subtotal or 0.0))
    min_order = max(0.0, float(match.get("min_order") or 0.0))
    if min_order > 0 and subtotal < min_order:
        min_fmt = f"R$ {min_order:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
        return CouponValidateResponse(
            valid=False,
            code=code,
            message=f"Cupom válido para pedidos a partir de {min_fmt}.",
        )

    dtype = "fixed" if match.get("discount_type") == "fixed" else "percent"
    val = max(0.0, float(match.get("value") or 0.0))
    if dtype == "percent":
        discount = round(subtotal * (min(val, 100.0) / 100.0), 2)
        desc_label = f"{val:g}% de desconto"
    else:
        discount = round(min(subtotal, val), 2) if subtotal > 0 else round(val, 2)
        val_fmt = f"R$ {val:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
        desc_label = f"{val_fmt} de desconto"

    return CouponValidateResponse(
        valid=True,
        code=code,
        discount_type=dtype,
        value=val,
        discount_amount=discount,
        message=f"Cupom {code} aplicado ({desc_label})!",
    )


_PWA_COLOR_MAP = {
    "blue": "#2563eb",
    "emerald": "#059669",
    "amber": "#d97706",
    "rose": "#e11d48",
    "purple": "#9333ea",
    "slate": "#0f172a",
}


@router.get("/{slug}/manifest.webmanifest", include_in_schema=False)
async def get_company_pwa_manifest(slug: str, db: AsyncSession = Depends(get_db)):
    """Manifesto PWA dinâmico para instalar cada loja/clínica/oficina como App próprio no celular!"""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    raw_color = (company.primary_color or "emerald").strip()
    theme_color = raw_color if raw_color.startswith("#") else _PWA_COLOR_MAP.get(raw_color, "#059669")
    bg_color = "#020617" if (company.theme_mode or "light") == "dark" else "#ffffff"
    short_name = (company.name or "Loja")[:24].strip()

    manifest = {
        "name": f"{company.name} — App Oficial",
        "short_name": short_name,
        "description": (company.tagline or f"Acesse {company.name} direto do seu celular!").strip(),
        "start_url": f"/loja/{quote(company.slug, safe='')}",
        "scope": "/",
        "display": "standalone",
        "orientation": "portrait-primary",
        "background_color": bg_color,
        "theme_color": theme_color,
        "lang": "pt-BR",
        "icons": [
            {
                "src": "/icons/icon-192.png",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "any maskable",
            },
            {
                "src": "/icons/icon-512.png",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "any maskable",
            },
        ],
    }
    return Response(
        content=json.dumps(manifest, ensure_ascii=False),
        media_type="application/manifest+json",
        headers={"Cache-Control": "no-cache"},
    )


class AIBuilderHistoryItem(BaseModel):
    sender: str
    text: str


class AIBuilderRequest(BaseModel):
    message: str
    history: List[AIBuilderHistoryItem] = []


_VALID_PRIMARY_COLORS = {"blue", "emerald", "amber", "rose", "purple", "slate"}
_VALID_FONTS = {"sans", "serif", "mono"}
_VALID_DELIVERY_MODES = {"none", "fixed", "neighborhood"}
_LAYOUT_LABELS = {
    "classic": "Clássico Central",
    "hero_cover": "Capa Impacto",
    "editorial": "Editorial",
    "compact_menu": "Cardápio Rápido",
}


def _parse_price_num(text: str) -> float:
    if not text:
        return 0.0
    cleaned = re.sub(r"[^\d.,]", "", str(text))
    if not cleaned:
        return 0.0
    if "," in cleaned and "." in cleaned:
        cleaned = cleaned.replace(".", "").replace(",", ".") if cleaned.rfind(",") > cleaned.rfind(".") else cleaned.replace(",", "")
    elif "," in cleaned:
        cleaned = cleaned.replace(",", ".")
    try:
        return float(cleaned)
    except ValueError:
        return 0.0


def _fmt_brl(val: float) -> str:
    safe = max(0.0, round(float(val), 2))
    return f"R$ {safe:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _norm_text(txt: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFD", str(txt or "").lower())
        if unicodedata.category(ch) != "Mn"
    ).strip()


@router.post("/{slug}/ai-builder")
async def ai_build_company(
    slug: str,
    payload: AIBuilderRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Copiloto Ayla Construtora: aplica pedidos em linguagem natural no site da empresa, analisa vendas/agenda privadas e cria posts."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso negado: você só pode editar a sua própria empresa.",
        )

    msg = (payload.message or "").strip()
    if not msg:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Digite ou fale o que deseja alterar.")
    if len(msg) > 2500:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pedido muito longo (máximo 2500 caracteres).")

    # Analytics ao vivo — ESTRITAMENTE PRIVADO ao login da própria empresa!
    live_analytics: dict
    if current_user.company_id == company.id:
        now_utc = datetime.now(timezone.utc)
        today_str = (now_utc - timedelta(hours=4)).strftime("%Y-%m-%d")
        week_cutoff = now_utc - timedelta(days=7)
        month_cutoff = now_utc - timedelta(days=30)

        ord_res = await db.execute(
            select(Order).where(Order.company_id == company.id).order_by(desc(Order.id))
        )
        all_orders = [
            o for o in ord_res.scalars().all()
            if (o.status or "").lower() not in ("cancelado", "aguardando_confirmacao", "descartado_seguranca")
        ]

        today_orders = 0
        today_rev = 0.0
        week_orders = 0
        week_rev = 0.0
        month_orders = 0
        month_rev = 0.0
        item_counts: Counter[str] = Counter()
        for o in all_orders:
            dt = o.created_at
            if dt and dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            val = _parse_price_num(o.total_display)
            if dt and dt >= month_cutoff:
                month_orders += 1
                month_rev += val
                for ln in (o.items_text or "").splitlines():
                    clean_ln = ln.strip().lstrip("•-*").strip()
                    if not clean_ln or clean_ln.lower().startswith(("taxa", "cupom", "desconto")):
                        continue
                    m_qty = re.match(r"^(\d+)\s*[xX]\s+(.+)$", clean_ln)
                    qty = int(m_qty.group(1)) if m_qty else 1
                    nm = (m_qty.group(2) if m_qty else clean_ln)
                    nm = re.sub(r"\s*\((?:R\$\s*)?\d+(?:[.,:]\d{1,2})?\)\s*$", "", nm).strip()
                    if nm:
                        item_counts[nm] += max(1, qty)
            if dt and dt >= week_cutoff:
                week_orders += 1
                week_rev += val
            if dt and (dt - timedelta(hours=4)).strftime("%Y-%m-%d") == today_str:
                today_orders += 1
                today_rev += val

        appt_res = await db.execute(
            select(Appointment).where(Appointment.company_id == company.id).order_by(desc(Appointment.id))
        )
        all_appts = [a for a in appt_res.scalars().all() if (a.status or "").lower() != "cancelado"]
        today_appts = [a for a in all_appts if (a.appointment_date or "") == today_str]
        month_appts = [
            a for a in all_appts
            if a.created_at and (a.created_at if a.created_at.tzinfo else a.created_at.replace(tzinfo=timezone.utc)) >= month_cutoff
        ]

        from app.routers.orders import build_company_crm_data
        crm_data = await build_company_crm_data(db, company)
        crm_summary = crm_data.get("summary") or {}
        crm_all = crm_data.get("customers") or []

        # Prioriza qualquer cliente cujo nome/telefone apareça na mensagem do dono + top 100 do CRM
        msg_norm = _norm_text(msg)
        msg_tokens = [tok for tok in re.findall(r"[a-z0-9]{3,}", msg_norm) if tok not in ("numero", "telefone", "contato", "cliente", "clientes", "passa", "qual", "total", "quantos", "whatsapp", "ayla")]
        matched_crm = []
        other_crm = []
        for c in crm_all:
            c_norm = _norm_text(f"{c.get('name', '')} {c.get('phone', '')} {c.get('extra_info', '')}")
            if msg_tokens and any(tok in c_norm for tok in msg_tokens):
                matched_crm.append(c)
            else:
                other_crm.append(c)
        crm_for_ai = (matched_crm + other_crm)[:100]

        live_analytics = {
            "today_orders": today_orders,
            "today_revenue": round(today_rev, 2),
            "week_orders": week_orders,
            "week_revenue": round(week_rev, 2),
            "month_orders": month_orders,
            "month_revenue": round(month_rev, 2),
            "all_time_orders": len(all_orders),
            "all_time_revenue": round(sum(_parse_price_num(o.total_display) for o in all_orders), 2),
            "top_items": [{"name": k, "qty": v} for k, v in item_counts.most_common(5)],
            "today_appointments_count": len(today_appts),
            "today_appointments": [
                {
                    "time": a.appointment_time,
                    "patient": a.patient_name,
                    "service": a.service_title,
                    "professional": a.professional_name,
                    "status": a.status,
                }
                for a in today_appts[:10]
            ],
            "month_appointments_count": len(month_appts),
            "crm_summary": {
                "total_customers_and_contacts": crm_summary.get("total_customers", 0),
                "customers_who_ordered_or_booked": crm_summary.get("buyers_count", 0),
                "whatsapp_contacts_without_order": crm_summary.get("contacts_without_order", 0),
                "vip_recurring_customers": crm_summary.get("recurring_customers", 0),
                "inactive_15d_customers": crm_summary.get("inactive_15d", 0),
            },
            "crm_customers": [
                {
                    "name": c.get("name", ""),
                    "phone": c.get("phone", ""),
                    "orders_count": c.get("orders_count", 0),
                    "appointments_count": c.get("appointments_count", 0),
                    "total_spent": c.get("total_spent", 0.0),
                    "address_or_info": c.get("extra_info", ""),
                    "last_summary": c.get("last_summary", ""),
                }
                for c in crm_for_ai
            ],
        }
    else:
        live_analytics = {
            "private_note": "Os números de faturamento e agenda de clientes são 100% privados do login da própria empresa."
        }

    base_origin = str(request.base_url).rstrip("/")
    store_url = f"{base_origin}/loja/{quote(company.slug, safe='')}"

    company_snapshot = {
        "name": company.name,
        "business_type": company.business_type,
        "store_url": store_url,
        "tagline": company.tagline,
        "primary_color": company.primary_color,
        "theme_mode": company.theme_mode,
        "layout_style": company.layout_style,
        "font_family": company.font_family,
        "section_title": company.section_title,
        "is_open": company.is_open,
        "whatsapp_enabled": bool(company.whatsapp_enabled),
        "whatsapp_audio_reply_mode": company.whatsapp_audio_reply_mode or "never",
        "whatsapp_pause_minutes": int(company.whatsapp_pause_minutes or 30),
        "hours": company.hours,
        "phone": company.phone,
        "address": company.address,
        "instagram_url": company.instagram_url,
        "pix_key": company.pix_key,
        "tv_ticker_text": company.tv_ticker_text,
        "insurance_plans": company.insurance_plans,
        "services_count": len(company.services or []),
        "existing_services": [
            {
                "title": s.title,
                "category": s.category,
                "price": s.price,
                "is_available": s.is_available,
            }
            for s in (company.services or [])[:120]
        ],
        "existing_promotions": [
            {"title": p.get("title", ""), "price": p.get("price", "")}
            for p in (company.promotions or [])[:6]
        ],
        "existing_coupons": [
            {"code": c.get("code", ""), "value": c.get("value", 0), "type": c.get("discount_type", "percent")}
            for c in (company.coupons or [])[:6]
            if c.get("is_active", True)
        ],
        "existing_team": [m.get("name", "") for m in (company.team_members or [])[:10]],
        "live_analytics": live_analytics,
    }

    history_list = [{"sender": h.sender, "text": h.text} for h in (payload.history or [])[-8:]]
    ai_out = await ai_service.build_company_from_prompt(company_snapshot, msg, history_list)

    updates = ai_out.get("updates") or {}
    applied_changes: list[str] = []

    # 1. Campos de texto seguros (NUNCA altera slug, business_type, assinatura ou avatar VIP!)
    text_fields = {
        "name": ("Nome da empresa", 100),
        "tagline": ("Frase/subtítulo", 250),
        "section_title": ("Título do catálogo", 60),
        "menu_note": ("Aviso/observação do cardápio", 600),
        "tv_ticker_text": ("Faixa de avisos do Modo TV", 600),
        "phone": ("WhatsApp/Telefone", 50),
        "email": ("E-mail", 100),
        "address": ("Endereço", 200),
        "hours": ("Horário de funcionamento", 100),
        "instagram_url": ("Instagram", 300),
        "pix_key": ("Chave Pix", 150),
        "delivery_fee_fixed": ("Taxa fixa de entrega", 40),
        "delivery_time_default": ("Tempo de entrega padrão", 60),
        "insurance_plans": ("Convênios / Veículos atendidos", 500),
        "ai_prompt_context": ("Instruções da IA", 2000),
        "closed_message": ("Aviso de loja fechada", 250),
        "whatsapp_call_auto_reply": ("Mensagem automática para ligações no WhatsApp", 300),
    }
    for field_key, (label, max_len) in text_fields.items():
        if field_key in updates and updates[field_key] is not None:
            val = str(updates[field_key]).strip()[:max_len]
            if val and getattr(company, field_key, "") != val:
                setattr(company, field_key, val)
                applied_changes.append(f"{label} atualizado")

    if "delivery_time_estimate" in updates and updates["delivery_time_estimate"] is not None:
        dte = str(updates["delivery_time_estimate"]).strip()[:60]
        if getattr(company, "delivery_time_estimate", "") != dte:
            company.delivery_time_estimate = dte
            applied_changes.append(
                f"⏱️ Prazo de entrega: {dte or 'Desativado (padrão)'}"
            )

    # 1b. Comandos operacionais rápidos (Abrir/Fechar loja agora, Pix antecipado)
    if "is_open" in updates and isinstance(updates["is_open"], bool):
        company.is_open = updates["is_open"]
        # Desativa temporariamente o horário automático para o comando manual "abre/fecha agora" valer imediatamente!
        company.auto_hours_enabled = False
        applied_changes.append(
            "🟢 Loja ABERTA agora (aceitando pedidos/atendimentos)"
            if updates["is_open"]
            else "🔴 Loja FECHADA agora"
        )

    if "web_order_security_mode" in updates and updates["web_order_security_mode"]:
        sm = str(updates["web_order_security_mode"]).strip().lower()
        if sm in ("none", "prepaid_pix", "confirm_all_whatsapp", "smart_shield"):
            company.web_order_security_mode = sm
            company.require_prepaid_pix_web = sm == "prepaid_pix"
            sm_labels = {
                "none": "Direto no Painel (sem trava)",
                "prepaid_pix": "Pix Antecipado obrigatório no site",
                "confirm_all_whatsapp": "Confirmar todo pedido do site no WhatsApp",
                "smart_shield": "Escudo Anti-Trote Inteligente IA",
            }
            applied_changes.append(f"🛡️ Segurança Anti-Trote: {sm_labels[sm]}")
    elif "require_prepaid_pix_web" in updates and isinstance(updates["require_prepaid_pix_web"], bool):
        company.require_prepaid_pix_web = updates["require_prepaid_pix_web"]
        company.web_order_security_mode = "prepaid_pix" if updates["require_prepaid_pix_web"] else "none"
        applied_changes.append(
            "Pix antecipado ativado no site"
            if updates["require_prepaid_pix_web"]
            else "Pix antecipado desativado no site"
        )

    if "whatsapp_enabled" in updates and isinstance(updates["whatsapp_enabled"], bool):
        company.whatsapp_enabled = updates["whatsapp_enabled"]
        applied_changes.append(
            "🤖 IA no WhatsApp ATIVADA"
            if updates["whatsapp_enabled"]
            else "⏸️ IA no WhatsApp DESATIVADA"
        )

    if "whatsapp_audio_reply_mode" in updates and updates["whatsapp_audio_reply_mode"]:
        warm = str(updates["whatsapp_audio_reply_mode"]).strip().lower()
        if warm in ("never", "when_audio", "always"):
            company.whatsapp_audio_reply_mode = warm
            audio_labels = {
                "never": "Somente texto",
                "when_audio": "Áudio quando cliente mandar áudio",
                "always": "Sempre responder por áudio",
            }
            applied_changes.append(f"🎙️ Resposta por áudio no WhatsApp: {audio_labels[warm]}")

    if "whatsapp_pause_minutes" in updates and updates["whatsapp_pause_minutes"] is not None:
        try:
            pmins = max(1, min(1440, int(updates["whatsapp_pause_minutes"])))
            company.whatsapp_pause_minutes = pmins
            applied_changes.append(f"⏱️ Pausa humana no WhatsApp: {pmins} min")
        except (TypeError, ValueError):
            pass

    # 2. Campos visuais validados
    if "primary_color" in updates and updates["primary_color"]:
        raw_c = str(updates["primary_color"]).strip()
        if raw_c in _VALID_PRIMARY_COLORS or (raw_c.startswith("#") and len(raw_c) in (4, 7)):
            company.primary_color = raw_c
            applied_changes.append(f"Cor principal: {raw_c}")

    if "theme_mode" in updates and updates["theme_mode"]:
        tm = str(updates["theme_mode"]).strip().lower()
        if tm in ("light", "dark"):
            company.theme_mode = tm
            applied_changes.append("Tema alterado para Modo Escuro" if tm == "dark" else "Tema alterado para Modo Claro")

    if "layout_style" in updates and updates["layout_style"]:
        ls = _normalize_layout_style(str(updates["layout_style"]))
        company.layout_style = ls
        applied_changes.append(f"Layout: {_LAYOUT_LABELS.get(ls, ls)}")

    if "font_family" in updates and updates["font_family"]:
        ff = str(updates["font_family"]).strip().lower()
        if ff in _VALID_FONTS:
            company.font_family = ff
            applied_changes.append(f"Tipografia: {ff}")

    if "delivery_fee_mode" in updates and updates["delivery_fee_mode"]:
        dfm = str(updates["delivery_fee_mode"]).strip().lower()
        if dfm in _VALID_DELIVERY_MODES:
            company.delivery_fee_mode = dfm
            applied_changes.append("Modo de taxa de entrega atualizado")

    if "booking_slot_minutes" in updates and updates["booking_slot_minutes"] is not None:
        try:
            mins = max(10, min(180, int(updates["booking_slot_minutes"])))
            company.booking_slot_minutes = mins
            applied_changes.append(f"Intervalo de agenda: {mins} min")
        except (TypeError, ValueError):
            pass

    # 3. Serviços / Produtos do catálogo
    add_services = ai_out.get("add_services") or []
    valid_new_services = [
        s for s in add_services if isinstance(s, dict) and str(s.get("title") or "").strip()
    ]
    if valid_new_services:
        if ai_out.get("replace_services"):
            company.services.clear()
        existing_titles = {str(s.title or "").strip().lower() for s in (company.services or [])}
        added_count = 0
        for s in valid_new_services[:30]:
            title = str(s.get("title") or "").strip()[:100]
            if not title:
                continue
            if not ai_out.get("replace_services") and title.lower() in existing_titles:
                # Atualiza preço/descrição se o item já existir
                for existing in company.services:
                    if existing.title.strip().lower() == title.lower():
                        if s.get("price"):
                            existing.price = str(s.get("price")).strip()[:40]
                        if s.get("description"):
                            existing.description = str(s.get("description")).strip()
                        if s.get("category"):
                            existing.category = str(s.get("category")).strip()[:50]
                        added_count += 1
                        break
                continue
            company.services.append(
                Service(
                    title=title,
                    category=str(s.get("category") or "").strip()[:50],
                    description=str(s.get("description") or "").strip(),
                    price=str(s.get("price") or "").strip()[:40],
                    options_json="[]",
                    image_url="",
                    is_available=True,
                )
            )
            existing_titles.add(title.lower())
            added_count += 1
        if added_count > 0:
            action_word = "substituídos" if ai_out.get("replace_services") else "adicionados/atualizados"
            applied_changes.append(f"{added_count} item(ns)/serviço(s) {action_word}")

    # 3b. Pausar / Reativar itens específicos sem apagar foto ou preço ("acabou a picanha" / "ativa a picanha")
    toggle_services = [
        t for t in (ai_out.get("toggle_services") or [])
        if isinstance(t, dict) and str(t.get("query") or t.get("title") or "").strip()
    ]
    if toggle_services and company.services:
        def _norm(txt: str) -> str:
            return "".join(
                ch for ch in unicodedata.normalize("NFD", str(txt or "").lower())
                if unicodedata.category(ch) != "Mn"
            ).strip()

        for tog in toggle_services[:15]:
            q_raw = str(tog.get("query") or tog.get("title") or "").strip()
            q_norm = _norm(q_raw)
            if not q_norm:
                continue
            target_avail = bool(tog.get("is_available", False))
            matched_titles = []
            for srv in company.services:
                if q_norm in _norm(srv.title):
                    srv.is_available = target_avail
                    matched_titles.append(srv.title)
            if matched_titles:
                status_icon = "🟢 Reativado" if target_avail else "⏸️ Pausado (esgotado)"
                applied_changes.append(f"{status_icon}: {', '.join(matched_titles)}")

    # 3c. Alteração de preços pontual ou em massa por categoria ("aumenta bebidas em R$ 2" / "muda preço do X-Bacon para R$ 35")
    update_prices = [
        u for u in (ai_out.get("update_prices") or [])
        if isinstance(u, dict)
    ]
    if update_prices and company.services:
        for op in update_prices[:15]:
            q_item = _norm_text(op.get("query") or op.get("title") or "")
            q_cat = _norm_text(op.get("category") or "")
            new_price_str = str(op.get("new_price") or "").strip()[:40]
            delta_val = op.get("delta")
            pct_val = op.get("percent")
            changed_items = []

            for srv in company.services:
                matched = False
                if q_item and q_item in _norm_text(srv.title):
                    matched = True
                elif q_cat:
                    if q_cat in ("all", "todos", "tudo", "geral", "cardapio"):
                        matched = True
                    elif q_cat in _norm_text(srv.category) or q_cat in _norm_text(srv.title):
                        matched = True
                if not matched:
                    continue

                if new_price_str:
                    srv.price = new_price_str
                    changed_items.append(f"{srv.title} ({new_price_str})")
                elif delta_val is not None:
                    cur = _parse_price_num(srv.price)
                    if cur > 0:
                        updated_p = _fmt_brl(cur + float(delta_val))
                        srv.price = updated_p
                        changed_items.append(f"{srv.title} → {updated_p}")
                elif pct_val is not None:
                    cur = _parse_price_num(srv.price)
                    if cur > 0:
                        updated_p = _fmt_brl(cur * (1.0 + float(pct_val) / 100.0))
                        srv.price = updated_p
                        changed_items.append(f"{srv.title} → {updated_p}")

            if changed_items:
                preview = ", ".join(changed_items[:4])
                extra = f" (+{len(changed_items) - 4})" if len(changed_items) > 4 else ""
                applied_changes.append(f"💲 Preço atualizado: {preview}{extra}")

    # 4. Promoções / Combos
    add_promos = [
        p for p in (ai_out.get("add_promotions") or [])
        if isinstance(p, dict) and str(p.get("title") or "").strip()
    ]
    if add_promos:
        current_promos = list(company.promotions or [])
        for p in add_promos[:6]:
            current_promos.append({
                "badge": str(p.get("badge") or "Destaque").strip()[:40],
                "title": str(p.get("title") or "").strip()[:100],
                "description": str(p.get("description") or "").strip()[:300],
                "original_price": str(p.get("original_price") or "").strip()[:40],
                "price": str(p.get("price") or "").strip()[:40],
                "image_url": "",
                "is_active": True,
            })
        company.promotions_json = json.dumps(current_promos, ensure_ascii=False)
        applied_changes.append(f"{len(add_promos)} promoção(ões) adicionada(s)")

    # 5. Cupons (somente delivery/comércio)
    add_coupons = [
        c for c in (ai_out.get("add_coupons") or [])
        if isinstance(c, dict) and str(c.get("code") or "").strip()
    ]
    if add_coupons and company.business_type not in ("clinic", "workshop", "salon"):
        current_coupons = list(company.coupons or [])
        existing_codes = {str(c.get("code") or "").upper() for c in current_coupons}
        added_cp = 0
        for c in add_coupons[:5]:
            code = str(c.get("code") or "").strip().upper().replace(" ", "")[:25]
            if not code or code in existing_codes:
                continue
            dtype = "fixed" if c.get("discount_type") == "fixed" else "percent"
            try:
                val = max(0.0, float(c.get("value") or 0))
                min_ord = max(0.0, float(c.get("min_order") or 0))
            except (TypeError, ValueError):
                val, min_ord = 10.0, 0.0
            current_coupons.append({
                "code": code,
                "discount_type": dtype,
                "value": val,
                "min_order": min_ord,
                "is_active": True,
            })
            existing_codes.add(code)
            added_cp += 1
        if added_cp:
            company.coupons_json = json.dumps(current_coupons, ensure_ascii=False)
            applied_changes.append(f"{added_cp} cupom(ns) criado(s)")

    # 6. Equipe / Especialistas / Mecânicos
    add_team = [
        m for m in (ai_out.get("add_team_members") or [])
        if isinstance(m, dict) and str(m.get("name") or "").strip()
    ]
    if add_team:
        current_team = list(company.team_members or [])
        for m in add_team[:10]:
            current_team.append({
                "name": str(m.get("name") or "").strip()[:100],
                "specialty": str(m.get("specialty") or "").strip()[:120],
                "registration": str(m.get("registration") or "").strip()[:80],
                "schedule_note": str(m.get("schedule_note") or "").strip()[:160],
                "bio": str(m.get("bio") or "").strip()[:400],
                "photo_url": "",
                "is_active": True,
            })
        company.team_members_json = json.dumps(current_team, ensure_ascii=False)
        applied_changes.append(f"{len(add_team)} profissional(is) adicionado(s) à equipe")

    if applied_changes:
        await db.commit()
        refreshed = await db.execute(select(Company).where(Company.id == company.id))
        company = refreshed.scalar_one()

    open_orders = await count_open_orders(db, company.id)
    company.effective_delivery_time = resolve_delivery_time(company, open_orders)

    # Sanitiza comandos de UI ao vivo no painel (Auto-Imprimir, Som, Trocar Aba, Tema do Painel)
    raw_ui = ai_out.get("ui_actions") if isinstance(ai_out.get("ui_actions"), dict) else {}
    safe_ui_actions: dict = {}
    if isinstance(raw_ui.get("auto_print"), bool):
        safe_ui_actions["auto_print"] = raw_ui["auto_print"]
        applied_changes.append(
            "🖨️ Auto-Imprimir LIGADO no painel" if raw_ui["auto_print"] else "🖨️ Auto-Imprimir DESLIGADO no painel"
        )
    if isinstance(raw_ui.get("sound_alerts"), bool):
        safe_ui_actions["sound_alerts"] = raw_ui["sound_alerts"]
        applied_changes.append(
            "🔔 Som & Notificações de Pedidos ATIVADOS" if raw_ui["sound_alerts"] else "🔕 Som & Notificações DESATIVADOS"
        )
    if str(raw_ui.get("open_tab") or "").strip().lower() in (
        "companies",
        "orders",
        "appointments",
        "whatsapp",
        "customers",
        "reports",
    ):
        safe_ui_actions["open_tab"] = str(raw_ui["open_tab"]).strip().lower()
    if str(raw_ui.get("admin_theme") or "").strip().lower() in ("dark", "light"):
        safe_ui_actions["admin_theme"] = str(raw_ui["admin_theme"]).strip().lower()
        applied_changes.append(
            "🌙 Painel alterado para Modo Escuro"
            if safe_ui_actions["admin_theme"] == "dark"
            else "☀️ Painel alterado para Modo Claro"
        )

    return {
        "reply": ai_out.get("reply") or "Alterações aplicadas e salvas!",
        "applied_changes": applied_changes,
        "marketing_copy": str(ai_out.get("marketing_copy") or "").strip(),
        "ui_actions": safe_ui_actions,
        "company": CompanyAdminSchema.model_validate(company).model_dump(mode="json"),
    }


@router.post("/{slug}/ai-builder/image")
async def ai_build_company_from_image(
    slug: str,
    file: UploadFile = File(...),
    instruction: str = Form(""),
    action: str = Form("auto"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ayla Gerente IA com Visão: lê foto de cardápio/tabela e cadastra itens, ou sobe foto direto como Logo, Banner ou Foto de Produto."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso negado: você só pode editar a sua própria empresa.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Imagem vazia.")
    if len(content) > 12 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Imagem muito grande (máximo 12 MB).")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        ext = ".jpg"

    instr = (instruction or "").strip()
    instr_norm = _norm_text(instr)
    act = (action or "auto").strip().lower()

    # Decide ação automaticamente se action == "auto"
    matched_product_srv = None
    if act == "auto":
        if any(w in instr_norm for w in ("logo", "logomarca", "logotipo")):
            act = "logo"
        elif any(w in instr_norm for w in ("banner", "capa", "fachada")):
            act = "banner"
        elif any(w in instr_norm for w in ("cardapio", "tabela", "lista", "importa", "cadastra", "menu")):
            act = "menu"
        else:
            # Verifica se o usuário citou algum produto/serviço existente (ex: "coloca essa foto na picanha")
            if instr_norm and company.services:
                for srv in company.services:
                    s_norm = _norm_text(srv.title)
                    if s_norm and (s_norm in instr_norm or any(tok in s_norm for tok in instr_norm.split() if len(tok) >= 4)):
                        matched_product_srv = srv
                        act = "product"
                        break
            if act == "auto":
                act = "menu"

    applied_changes: list[str] = []
    reply = ""

    if act == "logo":
        url = await save_media_bytes(content, ext=ext, folder="omnisite_ai")
        company.logo_url = url
        applied_changes.append("🏷️ Nova logo salva no site")
        reply = f"Prontinho! Já subi sua nova logo e apliquei em {company.name}. Clique abaixo para ver ao vivo!"
    elif act == "banner":
        url = await save_media_bytes(content, ext=ext, folder="omnisite_ai")
        company.banner_url = url
        applied_changes.append("🖼️ Novo banner de capa salvo no site")
        reply = f"Ficou lindo! Já subi a foto e atualizei o banner de capa de {company.name}."
    elif act == "product":
        if not matched_product_srv and company.services and instr_norm:
            for srv in company.services:
                s_norm = _norm_text(srv.title)
                if s_norm and (s_norm in instr_norm or any(tok in s_norm for tok in instr_norm.split() if len(tok) >= 4)):
                    matched_product_srv = srv
                    break
        if not matched_product_srv:
            return {
                "reply": "Não encontrei qual produto/serviço deve receber essa foto. Me diga o nome exato do item (ex: 'coloca na Picanha')!",
                "applied_changes": [],
                "marketing_copy": "",
                "company": CompanyAdminSchema.model_validate(company).model_dump(mode="json"),
            }
        url = await save_media_bytes(content, ext=ext, folder="omnisite_ai")
        matched_product_srv.image_url = url
        applied_changes.append(f"📸 Foto aplicada em: {matched_product_srv.title}")
        reply = f"Prontinho! Apliquei a foto em {matched_product_srv.title} e já deixei salvo no site!"
    else:
        # Leitura de Cardápio / Tabela de Preços por IA (Gemini Vision)
        extracted = await ai_service.parse_menu_from_image(
            content,
            mime_type=file.content_type or "image/jpeg",
            default_category="",
        )
        if not extracted:
            return {
                "reply": "Não consegui ler itens nessa foto. Tente tirar uma foto mais nítida e iluminada do cardápio ou tabela de preços!",
                "applied_changes": [],
                "marketing_copy": "",
                "company": CompanyAdminSchema.model_validate(company).model_dump(mode="json"),
            }
        existing_titles = {str(s.title or "").strip().lower() for s in (company.services or [])}
        added_count = 0
        for item in extracted[:50]:
            title = str(item.get("title") or "").strip()[:100]
            if not title:
                continue
            opts_raw = item.get("options") if isinstance(item.get("options"), list) else []
            opts_clean = [
                {
                    "name": str(o.get("name") or "").strip(),
                    "price": str(o.get("price") or "").strip(),
                    "description": str(o.get("description") or "").strip(),
                }
                for o in opts_raw
                if isinstance(o, dict) and str(o.get("name") or "").strip()
            ]
            if title.lower() in existing_titles:
                for existing in company.services:
                    if existing.title.strip().lower() == title.lower():
                        if item.get("price"):
                            existing.price = str(item.get("price")).strip()[:40]
                        if item.get("description"):
                            existing.description = str(item.get("description")).strip()
                        if opts_clean:
                            existing.options_json = json.dumps(opts_clean, ensure_ascii=False)
                        added_count += 1
                        break
                continue
            company.services.append(
                Service(
                    title=title,
                    category=str(item.get("category") or "").strip()[:50],
                    description=str(item.get("description") or "").strip(),
                    price=str(item.get("price") or "").strip()[:40],
                    options_json=json.dumps(opts_clean, ensure_ascii=False),
                    image_url="",
                    is_available=True,
                )
            )
            existing_titles.add(title.lower())
            added_count += 1

        applied_changes.append(f"📋 {added_count} item(ns) lidos da foto e salvos no catálogo")
        reply = f"Incrível! Li a foto do seu cardápio e já cadastrei {added_count} item(ns) com preços em {company.name}. Clique abaixo para ver ao vivo!"

    if applied_changes:
        await db.commit()
        refreshed = await db.execute(select(Company).where(Company.id == company.id))
        company = refreshed.scalar_one()

    open_orders = await count_open_orders(db, company.id)
    company.effective_delivery_time = resolve_delivery_time(company, open_orders)

    return {
        "reply": reply,
        "applied_changes": applied_changes,
        "marketing_copy": "",
        "company": CompanyAdminSchema.model_validate(company).model_dump(mode="json"),
    }
