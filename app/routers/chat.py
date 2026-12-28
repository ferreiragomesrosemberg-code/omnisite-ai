import time
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import Company
from app.schemas import ChatRequest, ChatResponse
from app.services.ai_service import (
    ai_service,
    build_company_context,
    count_open_orders,
    fetch_top_selling_items,
    resolve_delivery_time,
)

router = APIRouter(prefix="/companies", tags=["Atendimento com IA"])

# Rate limit simples em memória: máximo de 15 mensagens a cada 60 segundos por IP
RATE_LIMIT_MAX = 15
RATE_LIMIT_WINDOW_SECONDS = 60
_chat_requests_by_ip: dict[str, list[float]] = defaultdict(list)

def check_rate_limit(client_ip: str):
    now = time.monotonic()
    recent = [t for t in _chat_requests_by_ip[client_ip] if now - t < RATE_LIMIT_WINDOW_SECONDS]
    if len(recent) >= RATE_LIMIT_MAX:
        _chat_requests_by_ip[client_ip] = recent
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Muitas mensagens enviadas em pouco tempo. Aguarde alguns segundos e tente novamente."
        )
    recent.append(now)
    _chat_requests_by_ip[client_ip] = recent

@router.post("/{slug}/chat", response_model=ChatResponse)
async def chat_with_company_ai(
    slug: str,
    payload: ChatRequest,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Endpoint onde o visitante conversa com o assistente da empresa identificada pelo 'slug'.
    """
    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(client_ip)
    # 1. Busca a empresa e suas regras exclusivas no banco de dados de forma assíncrona
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()

    if not company:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Empresa '{slug}' não encontrada."
        )

    if company.is_subscription_blocked:
        return ChatResponse(
            reply="O atendimento virtual desta loja está temporariamente pausado. Por favor, entre em contato diretamente pelo telefone da loja."
        )

    # 2. Monta o catálogo, promoções, mais vendidos, agenda (se clínica) e prazo de entrega atual direto do banco
    top_items = await fetch_top_selling_items(db, company.id, limit=5)
    open_orders = await count_open_orders(db, company.id)
    effective_time = resolve_delivery_time(company, open_orders)
    upcoming_schedule = ""
    if getattr(company, "business_type", "delivery") in ("clinic", "workshop", "salon"):
        from app.routers.appointments import build_upcoming_schedule_context
        upcoming_schedule = await build_upcoming_schedule_context(db, company)
    full_context = build_company_context(
        company,
        cart_summary=payload.cart_summary,
        top_items=top_items,
        effective_delivery_time=effective_time,
        upcoming_schedule=upcoming_schedule,
    )

    # 3. Chama a IA passando o contexto completo atualizado do banco e histórico recente
    reply_text = await ai_service.generate_reply(
        company_name=company.name,
        company_rules=full_context,
        user_message=payload.message,
        history=payload.history
    )

    return ChatResponse(reply=reply_text)