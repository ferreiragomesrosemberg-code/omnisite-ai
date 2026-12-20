from datetime import datetime, timedelta, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Lead, User
from app.routers.auth import get_current_user
from app.schemas import LeadCreate, LeadOut, LeadStatusUpdate

router = APIRouter(tags=["Leads / Comercial"])

VALID_LEAD_STATUSES = {"novo", "em_contato", "cliente", "descartado"}

# Proteção simples anti-spam por IP (máx. 5 envios a cada 15 minutos)
_LEAD_IP_HITS: dict[str, list[datetime]] = {}


def _require_admin(user: User) -> None:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito ao administrador.")


@router.post("/leads", response_model=LeadOut, status_code=status.HTTP_201_CREATED)
async def create_lead(
    payload: LeadCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Recebe solicitação pública de teste grátis (15 dias) pela Landing Page."""
    name = (payload.name or "").strip()
    business_name = (payload.business_name or "").strip()
    whatsapp = (payload.whatsapp or "").strip()

    if len(name) < 2 or len(business_name) < 2 or len(whatsapp) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Preencha seu nome, nome do negócio e WhatsApp com DDD.",
        )

    client_ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "local")).split(",")[0].strip()
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=15)
    hits = [ts for ts in _LEAD_IP_HITS.get(client_ip, []) if ts >= cutoff]
    if len(hits) >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Muitas solicitações seguidas. Aguarde alguns minutos e tente novamente.",
        )
    hits.append(now)
    _LEAD_IP_HITS[client_ip] = hits

    lead = Lead(
        name=name[:100],
        business_name=business_name[:120],
        whatsapp=whatsapp[:40],
        city=(payload.city or "").strip()[:100],
        segment=(payload.segment or "Delivery / Alimentação").strip()[:60],
        notes=(payload.notes or "").strip()[:500],
        status="novo",
    )
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return lead


@router.get("/leads", response_model=List[LeadOut])
async def list_leads(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lista interessados que solicitaram teste grátis (somente Super-Admin)."""
    _require_admin(current_user)
    res = await db.execute(select(Lead).order_by(desc(Lead.id)).limit(100))
    return res.scalars().all()


@router.put("/leads/{lead_id}", response_model=LeadOut)
async def update_lead_status(
    lead_id: int,
    payload: LeadStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Atualiza status de atendimento de um interessado (somente Super-Admin)."""
    _require_admin(current_user)
    new_status = (payload.status or "").strip().lower()
    if new_status not in VALID_LEAD_STATUSES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Status inválido.")

    res = await db.execute(select(Lead).where(Lead.id == lead_id))
    lead = res.scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interessado não encontrado.")

    lead.status = new_status
    await db.commit()
    await db.refresh(lead)
    return lead


@router.delete("/leads/{lead_id}")
async def delete_lead(
    lead_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Remove um interessado da lista (somente Super-Admin)."""
    _require_admin(current_user)
    res = await db.execute(select(Lead).where(Lead.id == lead_id))
    lead = res.scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interessado não encontrado.")

    await db.delete(lead)
    await db.commit()
    return {"deleted": True, "lead_id": lead_id}
