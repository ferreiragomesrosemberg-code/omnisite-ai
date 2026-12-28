from datetime import datetime, timedelta, timezone
import re
import secrets
from typing import List
from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Company, Lead, Service, User
from app.routers.auth import (
    _infer_business_type,
    _slugify_company,
    _starter_services_for_segment,
    get_current_user,
)
from app.schemas import LeadCreate, LeadOut, LeadStatusUpdate
from app.security import create_access_token, get_password_hash
from app.services.ai_service import ai_service

router = APIRouter(tags=["Leads / Comercial"])

VALID_LEAD_STATUSES = {"novo", "em_contato", "cliente", "descartado"}

# Proteção simples anti-spam por IP (máx. 5 envios de lead / 15 min; máx. 25 msgs chat / 10 min; máx. 3 lojas teste / 30 min)
_LEAD_IP_HITS: dict[str, list[datetime]] = {}
_SALES_CHAT_IP_HITS: dict[str, list[datetime]] = {}
_TRIAL_IP_HITS: dict[str, list[datetime]] = {}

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
        notes=(payload.notes or "").strip()[:2000],
        status="novo",
    )
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return lead


class StartTrialRequest(BaseModel):
    name: str
    business_name: str
    whatsapp: str
    city: str = ""
    segment: str = "Bares, Espetarias & Restaurantes"
    email: str
    password: str


_EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$")


@router.post("/leads/start-trial", status_code=status.HTTP_201_CREATED)
async def start_instant_trial(
    payload: StartTrialRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Cria Lead + Loja Teste de 15 Dias Grátis + Login Owner escolhido pelo cliente para o Assistente Guiado da Ayla."""
    name = (payload.name or "").strip()
    business_name = (payload.business_name or "").strip()
    whatsapp = (payload.whatsapp or "").strip()
    city = (payload.city or "").strip()[:100]
    segment = (payload.segment or "Comércio Local").strip()[:60]
    owner_email = (payload.email or "").strip().lower()
    owner_password = (payload.password or "").strip()

    if len(name) < 2 or len(business_name) < 2 or len(whatsapp) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Preencha seu nome, nome da empresa e WhatsApp com DDD.",
        )

    if not _EMAIL_REGEX.match(owner_email) or ".." in owner_email or len(owner_email) > 120:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe um e-mail válido (ex: seunome@gmail.com) — ele será seu login e contato oficial.",
        )

    if len(owner_password) < 6 or len(owner_password) > 72:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Crie uma senha com pelo menos 6 caracteres para proteger seu painel.",
        )

    existing_user = await db.execute(select(User).where(User.email == owner_email))
    if existing_user.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este e-mail já possui uma conta cadastrada! Faça login em /admin ou use outro e-mail.",
        )

    client_ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "local")).split(",")[0].strip()
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=30)
    hits = [ts for ts in _TRIAL_IP_HITS.get(client_ip, []) if ts >= cutoff]
    if len(hits) >= 3:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Limite temporário de testes atingido neste aparelho. Aguarde alguns minutos ou fale com nossa equipe!",
        )
    hits.append(now)
    _TRIAL_IP_HITS[client_ip] = hits

    business_type = _infer_business_type(segment)
    default_color = "rose" if any(k in segment.lower() for k in ("sal", "belez", "estet")) else (
        "blue" if business_type in ("clinic", "workshop") else "emerald"
    )

    base_slug = _slugify_company(business_name)
    slug = base_slug
    suffix = 2
    while True:
        existing_co = await db.execute(select(Company).where(Company.slug == slug))
        if not existing_co.scalar_one_or_none():
            break
        slug = f"{base_slug}-{suffix}"
        suffix += 1

    starter = _starter_services_for_segment(segment, business_type, "")
    new_company = Company(
        slug=slug,
        name=business_name[:120],
        tagline=f"{business_name} — {segment}"[:180],
        business_type=business_type,
        primary_color=default_color,
        font_family="sans",
        theme_mode="light",
        layout_style="hero_cover",
        section_title="Nossos Serviços" if business_type in ("retail", "clinic", "workshop", "salon") else "Nosso Cardápio",
        menu_note="Prévia de 15 dias grátis criada com a Ayla — personalize fotos, banner e preços quando quiser!",
        email=owner_email,
        phone=whatsapp[:40],
        address=city or "Atendimento local",
        hours="Seg a Sáb • 08h às 19h",
        order_channel="both",
        is_open=True,
        subscription_status="trial",
        subscription_expires_at=now + timedelta(days=15),
        ai_prompt_context=(
            f"Você é a atendente virtual oficial da {business_name} ({segment}) em {city or 'sua cidade'}. "
            f"Atenda com simpatia, apresente os serviços/produtos, tire dúvidas e ajude o cliente."
        ),
    )
    for s in starter:
        new_company.services.append(
            Service(
                title=s["title"],
                category=s["category"],
                description=s["description"],
                price=s["price"],
                options_json="[]",
                image_url="",
                is_available=True,
            )
        )

    db.add(new_company)
    await db.flush()

    new_user = User(
        email=owner_email,
        hashed_password=get_password_hash(owner_password),
        role="owner",
        company_id=new_company.id,
        is_active=True,
    )
    db.add(new_user)

    lead = Lead(
        name=name[:100],
        business_name=business_name[:120],
        whatsapp=whatsapp[:40],
        city=city,
        segment=segment,
        notes=f"✨ Teste 15 dias iniciado pela Ayla! Loja criada: /loja/{slug} | Login dono: {owner_email}",
        status="novo",
    )
    db.add(lead)
    await db.commit()
    await db.refresh(new_company)
    await db.refresh(new_user)
    await db.refresh(lead)

    access_token = create_access_token({
        "sub": new_user.email,
        "user_id": new_user.id,
        "role": "owner",
        "company_id": new_company.id,
        "company_slug": slug,
    })

    return {
        "ok": True,
        "lead_id": lead.id,
        "company_slug": slug,
        "company_name": new_company.name,
        "business_type": business_type,
        "primary_color": default_color,
        "theme_mode": "light",
        "layout_style": "hero_cover",
        "hours": new_company.hours,
        "address": new_company.address,
        "services": starter,
        "owner_email": owner_email,
        "access_token": access_token,
        "role": "owner",
        "site_path": f"/loja/{quote(slug, safe='')}",
        "trial_days": 15,
    }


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
