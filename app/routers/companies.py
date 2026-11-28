from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List

from app.database import get_db
from app.models import Company
from app.schemas import CompanySchema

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