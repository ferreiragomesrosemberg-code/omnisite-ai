from datetime import datetime, timedelta, timezone
import json
from urllib.parse import quote
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List

from app.database import get_db
from app.models import Company, Service, User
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
    return val if val in ("delivery", "retail", "clinic", "workshop") else "delivery"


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
    result = await db.execute(select(Company))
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
        require_prepaid_pix_web=payload.require_prepaid_pix_web,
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
    if payload.require_prepaid_pix_web is not None:
        company.require_prepaid_pix_web = payload.require_prepaid_pix_web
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
    """Remove uma empresa e seus serviços do sistema (somente Super Admin)."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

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
