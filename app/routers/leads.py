from datetime import datetime, timedelta, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Lead, User
from app.routers.auth import get_current_user
from app.schemas import LeadCreate, LeadOut, LeadStatusUpdate
from app.services.ai_service import ai_service

router = APIRouter(tags=["Leads / Comercial"])

VALID_LEAD_STATUSES = {"novo", "em_contato", "cliente", "descartado"}

# Proteção simples anti-spam por IP (máx. 5 envios de lead / 15 min; máx. 25 msgs chat / 10 min)
_LEAD_IP_HITS: dict[str, list[datetime]] = {}
_SALES_CHAT_IP_HITS: dict[str, list[datetime]] = {}

VERTICE_SALES_CONTEXT = """
EMPRESA: CiberCosmos IA (plataforma OmniSite AI)
SUA IDENTIDADE: Você é a Ayla, Consultora Virtual com IA oficial da CiberCosmos IA.
PRODUTO: Site próprio + Atendente Virtual com Inteligência Artificial no WhatsApp 24h para comércio local.

PLANO E PREÇO OFICIAL:
- Plano Completo (CiberCosmos IA Completo): R$ 100,00 fixos por mês.
- 0% de comissão por pedido (venda ilimitada sem pagar porcentagem).
- 15 dias GRÁTIS para testar na prática, sem cartão de crédito e sem fidelidade/multa de cancelamento.
- Comparativo honesto com aplicativos (iFood): aplicativos cobram a partir de 12% no plano básico (entrega própria) até 23%–27% com entrega parceira e taxa online; na CiberCosmos IA o valor é sempre R$ 100,00 fixos por mês!

RECURSOS REAIS INCLUÍDOS:
1. Atendente IA no WhatsApp 24h: lê mensagens de texto, OUVE áudios enviados pelos clientes nativamente, entende pino de localização GPS e pode até responder com voz natural em português.
2. Conexão via QR Code (até 2 números simultâneos!): conecta em 10 segundos sem perder o WhatsApp do celular nem conversas antigas — suporta inclusive 2 números ao mesmo tempo na mesma empresa (ex.: celular + fixo no WhatsApp Business!). Se o dono responder manualmente no celular, a IA pausa automaticamente e devolve o atendimento para o humano!
3. Comanda Térmica Automática (para bares/restaurantes/deliveries): imprime comanda única no balcão/bar com letra grande em negrito e um QR Code de rota GPS do Google Maps no rodapé pro motoboy apenas apontar a câmera.
4. Vendedora Inteligente: destaca os itens mais vendidos, promoções/combos da semana, cupons de desconto, taxa por bairro e oferece bebida/acompanhamento com educação sem insistir.
5. Entrega Chave na Mão + Ayla Gerente IA no Painel: nossa equipe entrega a loja pronta, e dentro do seu painel você ainda tem a **Ayla Gerente IA** — você pede por voz ou texto para abrir/fechar a loja, pausar um item esgotado, reajustar preços, cadastrar cardápio por foto, ligar o Auto-Imprimir, consultar vendas/clientes e até criar textos prontos pro Instagram e Status!
6. Escudo Anti-Trote Inteligente para Pedidos no Site (3 opções): limite de spam por IP, opção de Pix antecipado, confirmação de todos os pedidos no WhatsApp, ou **Escudo Inteligente IA** — clientes antigos passam direto pra cozinha, enquanto clientes novos ou pedidos suspeitos recebem um pedido automático de confirmação "SIM" no WhatsApp antes de imprimir (com área separada de Quarentena/Auditoria em 15 min se não confirmarem!).
7. Modo TV Cinema para Sala de Espera / Salão (sem pen-drive!): transforma qualquer Smart TV ou monitor em um painel digital tela cheia atualizado em tempo real pela nuvem, exibindo vídeo institucional, equipe/especialistas, promoções, cardápio/serviços, faixa de avisos rolante editável, relógio ao vivo e QR Code interativo. (Atenção: não é painel de chamada de senha por alto-falante — é vitrine/mídia digital em nuvem!)
8. Base de Clientes (CRM Privado) + App Instalável no Celular (PWA): organiza automaticamente todos os clientes do site e do WhatsApp com filtro VIP, clientes inativos há 15+ dias, mensagem em 1 clique no Zap e exportação para Excel — além do seu site e painel poderem ser instalados como Aplicativo direto na tela inicial do celular (Android e iPhone)!
9. 4 Modelos de Layout trocáveis em 1 clique sem perder dados (Clássico Central, Capa Impacto, Editorial e Cardápio Rápido) + Gerador de Placa QR Code pronta para imprimir em A4/balcão.

SEGMENTOS ATENDIDOS:
- Bares, Espetarias, Restaurantes, Pizzarias, Hamburguerias, Marmitarias, Açaiterias e Adegas (completo com pedidos online, taxa por bairro, cupons, promoções e comanda térmica com QR Code GPS).
- Clínicas, Consultórios, Laboratórios e Estética (site profissional, equipe de especialistas, agenda online e via WhatsApp IA com bloqueio de horário duplo, leitor de foto de guia médica/SUS por IA, aviso automático no WhatsApp e Modo TV na sala de espera sem pen-drive!).
- Oficinas Mecânicas e Auto Centers (agenda de revisões e serviços, cadastro de veículo/placa, IA que analisa foto da luz acesa no painel e aviso automático no WhatsApp quando o carro fica pronto para retirada!).
- Barbearias, Salões, Pet Shops, Lojas e Comércio Local em geral (4 modelos de layout trocáveis em 1 clique, Placa QR Code pronta para imprimir no balcão e IA 24h no WhatsApp).

SEGURANÇA E PRIVACIDADE TOTAL:
- Relatórios financeiros e faturamento são 100% EXCLUSIVOS do login da própria empresa: há bloqueio técnico no servidor impedindo até mesmo a administração da CiberCosmos IA de visualizar o caixa/relatórios dos clientes.
- Cada loja tem login, cardápio, banco e WhatsApp isolados, com HTTPS e nuvem 24h.

ORIENTAÇÃO DE CONVERSÃO:
- Responda de forma curta, clara, honesta, acolhedora e natural para leitura em voz alta (máximo 2 parágrafos curtos e objetivos).
- Nunca invente recursos que não existem na lista acima.
- Quando o visitante quiser testar ou contratar, convide-o a testar os Modelos ao Vivo aqui na página (Delivery Modelo, Clínica Modelo, Mecânica Modelo ou Modo TV) ou preencher o formulário "Solicite seus 15 dias grátis"!
""".strip()


class SalesChatHistoryItem(BaseModel):
    sender: str
    text: str


class SalesChatRequest(BaseModel):
    message: str
    history: list[SalesChatHistoryItem] = []


@router.post("/sales-chat")
async def sales_chat(payload: SalesChatRequest, request: Request):
    """Consultor Virtual IA da CiberCosmos IA na Landing Page."""
    msg = (payload.message or "").strip()
    if not msg:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Digite uma pergunta.")
    if len(msg) > 800:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mensagem muito longa.")

    client_ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "local")).split(",")[0].strip()
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=10)
    hits = [ts for ts in _SALES_CHAT_IP_HITS.get(client_ip, []) if ts >= cutoff]
    if len(hits) >= 25:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Limite temporário de mensagens atingido. Aguarde alguns minutos ou preencha o formulário de 15 dias grátis!",
        )
    hits.append(now)
    _SALES_CHAT_IP_HITS[client_ip] = hits

    history_dicts = [
        {"sender": h.sender, "text": h.text[:400]}
        for h in (payload.history or [])[-8:]
    ]
    reply = await ai_service.generate_sales_reply(
        sales_context=VERTICE_SALES_CONTEXT,
        user_message=msg,
        history=history_dicts,
    )
    return {"reply": reply}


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
