from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List

from app.database import get_db
from app.models import Company, Service
from app.schemas import CompanySchema, CompanyCreate

router = APIRouter(prefix="/companies", tags=["Empresas Multi-tenant"])

@router.get("/", response_model=List[CompanySchema])
async def list_companies(db: AsyncSession = Depends(get_db)):
    """Lista todas as empresas cadastradas na plataforma."""
    # Consulta assíncrona com SQLAlchemy 2.0
    result = await db.execute(select(Company))
    companies = result.scalars().all()
    return companies

@router.get("/{slug}", response_model=CompanySchema)
async def get_company(slug: str, db: AsyncSession = Depends(get_db)):
    """Busca os dados de uma empresa específica pelo seu slug (ex: 'barbearia-vip')."""
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()
    
    if not company:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Empresa com identificador '{slug}' não foi encontrada."
        )
    return company

@router.post("/", response_model=CompanySchema, status_code=status.HTTP_201_CREATED)
async def create_company(payload: CompanyCreate, db: AsyncSession = Depends(get_db)):
    """Cria uma nova empresa e seus serviços diretamente pelo painel administrativo."""
    # 1. Verifica se já existe uma empresa com esse slug
    existing = await db.execute(select(Company).where(Company.slug == payload.slug))
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Já existe uma empresa cadastrada com o identificador '{payload.slug}'."
        )

    # 2. Cria a nova empresa
    new_company = Company(
        slug=payload.slug,
        name=payload.name,
        tagline=payload.tagline,
        primary_color=payload.primary_color,
        email=payload.email,
        phone=payload.phone,
        address=payload.address,
        hours=payload.hours,
        ai_prompt_context=payload.ai_prompt_context
    )

    # 3. Adiciona os serviços se houver
    for s in payload.services:
        new_company.services.append(Service(title=s.title, description=s.description))

    db.add(new_company)
    await db.commit()
    await db.refresh(new_company)
    return new_company