from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import Company
from app.schemas import ChatRequest, ChatResponse
from app.services.ai_service import ai_service

router = APIRouter(prefix="/companies", tags=["Atendimento com IA"])

@router.post("/{slug}/chat", response_model=ChatResponse)
async def chat_with_company_ai(
    slug: str,
    payload: ChatRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Endpoint onde o visitante conversa com o assistente da empresa identificada pelo 'slug'.
    """
    # 1. Busca a empresa e suas regras exclusivas no banco de dados de forma assíncrona
    result = await db.execute(select(Company).where(Company.slug == slug))
    company = result.scalar_one_or_none()

    if not company:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Empresa '{slug}' não encontrada."
        )

    # 2. Chama a IA passando o nome da empresa, o contexto/regras e a dúvida do cliente
    reply_text = await ai_service.generate_reply(
        company_name=company.name,
        company_rules=company.ai_prompt_context,
        user_message=payload.message
    )

    return ChatResponse(reply=reply_text)