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

    # 2. Monta o catálogo e os dados oficiais direto do banco para a IA nunca desatualizar
    if company.services:
        itens_texto = "\n".join(
            f"- {'[ESGOTADO NO MOMENTO] ' if s.is_available is False else ''}{s.title}"
            + (f" (Preço: {s.price})" if s.price else "")
            + (f": {s.description}" if s.description else "")
            for s in company.services
        )
    else:
        itens_texto = "Nenhum item cadastrado no momento."

    full_context = f"""
DADOS OFICIAIS DA EMPRESA:
- Nome: {company.name}
- Slogan: {company.tagline or 'Não informado'}
- Horário de Funcionamento: {company.hours or 'Não informado'}
- Telefone / WhatsApp: {company.phone or 'Não informado'}
- Endereço: {company.address or 'Não informado'}

{company.section_title or 'PRODUTOS E SERVIÇOS'} DISPONÍVEIS:
{itens_texto}

REGRAS E PERSONALIDADE DEFINIDAS PELO DONO:
{company.ai_prompt_context or 'Atenda com cordialidade e objetividade.'}
{f"\nCARRINHO ATUAL DO CLIENTE NO SITE:\n{payload.cart_summary}" if payload.cart_summary else ""}
""".strip()

    # 3. Chama a IA passando o contexto completo atualizado do banco e histórico recente
    reply_text = await ai_service.generate_reply(
        company_name=company.name,
        company_rules=full_context,
        user_message=payload.message,
        history=payload.history
    )

    return ChatResponse(reply=reply_text)