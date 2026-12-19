import json
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List

from app.database import get_db
from app.models import Company, Service, User
from app.schemas import CompanySchema, CompanyAdminSchema, CompanyCreate, CompanyUpdate
from app.routers.auth import get_current_user, require_admin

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

@router.get("/", response_model=List[CompanySchema])
async def list_companies(db: AsyncSession = Depends(get_db)):
    """Lista todas as empresas cadastradas na plataforma (público para a vitrine)."""
    result = await db.execute(select(Company))
    return result.scalars().all()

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
        primary_color=payload.primary_color,
        font_family=payload.font_family,
        section_title=payload.section_title,
        menu_note=payload.menu_note,
        logo_url=payload.logo_url,
        banner_url=payload.banner_url,
        video_url=payload.video_url,
        email=payload.email,
        phone=payload.phone,
        address=payload.address,
        hours=payload.hours,
        instagram_url=payload.instagram_url,
        maps_url=payload.maps_url,
        order_channel=payload.order_channel,
        is_open=payload.is_open,
        closed_message=payload.closed_message,
        delivery_fee_mode=payload.delivery_fee_mode,
        delivery_fee_fixed=payload.delivery_fee_fixed,
        delivery_zones_json=_serialize_delivery_zones(payload.delivery_zones),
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
    if payload.primary_color is not None:
        company.primary_color = payload.primary_color
    if payload.font_family is not None:
        company.font_family = payload.font_family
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
    if payload.is_open is not None:
        company.is_open = payload.is_open
    if payload.closed_message is not None:
        company.closed_message = payload.closed_message
    if payload.delivery_fee_mode is not None:
        company.delivery_fee_mode = payload.delivery_fee_mode
    if payload.delivery_fee_fixed is not None:
        company.delivery_fee_fixed = payload.delivery_fee_fixed
    if payload.delivery_zones is not None:
        company.delivery_zones_json = _serialize_delivery_zones(payload.delivery_zones)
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
