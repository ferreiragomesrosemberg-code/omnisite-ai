from collections import Counter
import json
import os
import re
from typing import Any, Optional
from urllib.parse import quote
from dotenv import load_dotenv

load_dotenv()


async def fetch_top_selling_items(db, company_id: int, limit: int = 5) -> list[str]:
    """Busca os itens mais pedidos recentemente na empresa para a IA recomendar quando o cliente pedir sugestão."""
    try:
        from sqlalchemy import select, desc
        from app.models import Order

        res = await db.execute(
            select(Order.items_text)
            .where(Order.company_id == company_id, Order.status != "cancelado")
            .order_by(desc(Order.id))
            .limit(100)
        )
        counter: Counter[str] = Counter()
        for (items_text,) in res.fetchall():
            for raw_line in (items_text or "").splitlines():
                line = raw_line.strip().lstrip("•-*").strip()
                if not line:
                    continue
                low = line.lower()
                if low.startswith("taxa de entrega") or low.startswith("cupom") or low.startswith("desconto"):
                    continue
                m = re.match(r"^(\d+)\s*[xX]\s+(.+)$", line)
                qty = int(m.group(1)) if m else 1
                name = m.group(2).strip() if m else line
                name = re.sub(r"\s*\((?:R\$\s*)?\d+(?:[.,:]\d{1,2})?\)\s*$", "", name).strip()
                if name:
                    counter[name] += max(1, qty)
        return [name for name, _ in counter.most_common(limit)]
    except Exception:
        return []


async def count_open_orders(db, company_id: int) -> int:
    """Conta quantos pedidos estão ativos na fila (aguardando_pix, novo, em_preparo)."""
    try:
        from sqlalchemy import select
        from app.models import Order

        res = await db.execute(
            select(Order.id).where(
                Order.company_id == company_id,
                Order.status.in_(["aguardando_pix", "novo", "em_preparo"]),
            )
        )
        return len(res.fetchall())
    except Exception:
        return 0


async def fetch_customer_last_order(db, company_id: int, customer_phone: str) -> Optional[dict[str, Any]]:
    """Busca o último pedido não-cancelado deste cliente (telefone) na empresa para Memória VIP."""
    digits = re.sub(r"\D", "", customer_phone or "")
    if len(digits) < 8:
        return None
    tail = digits[-10:]
    try:
        from sqlalchemy import select, desc
        from app.models import Order

        res = await db.execute(
            select(Order)
            .where(Order.company_id == company_id, Order.status != "cancelado")
            .order_by(desc(Order.id))
            .limit(80)
        )
        for order in res.scalars().all():
            o_digits = re.sub(r"\D", "", order.customer_phone or "")
            if o_digits and (o_digits == digits or o_digits.endswith(tail)):
                created_str = ""
                if order.created_at:
                    created_str = order.created_at.strftime("%d/%m/%Y")
                return {
                    "id": order.id,
                    "customer_name": order.customer_name or "",
                    "delivery_type": order.delivery_type or "Entrega",
                    "address": order.address or "",
                    "payment_method": order.payment_method or "",
                    "items_text": (order.items_text or "").strip(),
                    "total_display": order.total_display or "",
                    "date_str": created_str,
                }
        return None
    except Exception:
        return None


def resolve_delivery_time(company, open_orders_count: int = 0) -> str:
    """
    Resolve o prazo de entrega atual da loja:
    - Se o controle de fluxo estiver ativo em 'auto': estima pela fila de pedidos abertos.
    - Se o balconista selecionou uma faixa (ex: '40 a 60 min'): usa a faixa exata escolhida.
    - Se o controle de fluxo estiver desativado (''): usa o prazo padrão min–max (delivery_time_default),
      ex: '20 a 120 min (conforme o movimento)'.
    """
    mode = (getattr(company, "delivery_time_estimate", "") or "").strip()
    if mode.lower() == "auto":
        if open_orders_count <= 2:
            return "20 a 40 min"
        if open_orders_count <= 5:
            return "40 a 60 min"
        if open_orders_count <= 9:
            return "60 a 90 min"
        return "90 a 120 min"
    if mode and mode.lower() != "off":
        return mode
    default_range = (getattr(company, "delivery_time_default", "") or "").strip()
    return default_range


def build_company_context(
    company,
    cart_summary: str = "",
    top_items: list[str] | None = None,
    effective_delivery_time: str = "",
    customer_last_order: Optional[dict[str, Any]] = None,
    upcoming_schedule: str = "",
) -> str:
    """Monta o catálogo e os dados oficiais direto do banco para a IA nunca desatualizar."""
    if company.services:
        linhas = []
        for s in company.services:
            prefixo = "[ESGOTADO NO MOMENTO] " if s.is_available is False else ""
            cat = f"[{s.category}] " if getattr(s, "category", "") else ""
            opts = getattr(s, "options", None) or []
            if opts:
                opts_txt = " | ".join(
                    f"{o.get('name', '')}"
                    + (f" ({o.get('price')})" if o.get("price") else "")
                    + (f" - {o.get('description')}" if o.get("description") else "")
                    for o in opts
                    if o.get("name")
                )
                linha = f"- {prefixo}{cat}{s.title} [Opções: {opts_txt}]"
                if s.description:
                    linha += f": {s.description}"
            else:
                linha = (
                    f"- {prefixo}{cat}{s.title}"
                    + (f" (Preço: {s.price})" if s.price else "")
                    + (f": {s.description}" if s.description else "")
                )
            linhas.append(linha)
        itens_texto = "\n".join(linhas)
    else:
        itens_texto = "Nenhum item cadastrado no momento."

    menu_note = getattr(company, "menu_note", "") or ""
    menu_note_block = f"\nOBSERVAÇÕES / LEGENDA DO CARDÁPIO:\n{menu_note}\n" if menu_note.strip() else ""

    is_open = getattr(company, "effective_is_open", getattr(company, "is_open", True))
    auto_note = (getattr(company, "auto_hours_status_note", "") or "").strip()
    closed_msg = (getattr(company, "closed_message", "") or "").strip()
    if is_open is False:
        status_str = "FECHADA NO MOMENTO (NÃO ACEITAR NOVOS PEDIDOS AGORA)"
        if closed_msg:
            status_str += f" — Aviso oficial: {closed_msg}"
        elif auto_note:
            status_str += f" — {auto_note}"
    else:
        status_str = "ABERTA PARA PEDIDOS"
        if auto_note and "automático" in auto_note:
            status_str += f" ({auto_note})"

    fee_mode = getattr(company, "delivery_fee_mode", "none") or "none"
    fee_fixed = (getattr(company, "delivery_fee_fixed", "") or "").strip()
    zones = getattr(company, "delivery_zones", None) or []
    if fee_mode == "fixed" and fee_fixed:
        delivery_block = f"\nTAXAS DE ENTREGA:\n- Taxa fixa de entrega: {fee_fixed}\n- Retirada no local: Grátis\n"
    elif fee_mode == "neighborhood" and zones:
        zones_lines = "\n".join(
            f"- {z.get('name')}: {z.get('fee') or 'Grátis'}"
            for z in zones
            if z.get("name")
        )
        delivery_block = f"\nTAXAS DE ENTREGA POR BAIRRO:\n{zones_lines}\n- Retirada no local: Grátis\n"
    else:
        delivery_block = ""

    coupons = getattr(company, "coupons", None) or []
    active_coupons = [
        c for c in coupons if isinstance(c, dict) and c.get("code") and c.get("is_active", True)
    ]
    if active_coupons:
        coupon_lines = []
        for c in active_coupons:
            code = str(c.get("code", "")).upper()
            val = float(c.get("value") or 0)
            dtype = c.get("discount_type", "percent")
            desc = f"{val:g}% OFF" if dtype == "percent" else f"R$ {val:.2f} OFF".replace(".", ",")
            min_ord = float(c.get("min_order") or 0)
            min_txt = f" (pedido mínimo R$ {min_ord:.2f})".replace(".", ",") if min_ord > 0 else ""
            coupon_lines.append(f"- Código {code}: {desc}{min_txt}")
        coupons_block = "\nCUPONS DE DESCONTO ATIVOS (aplique se o cliente informar o código):\n" + "\n".join(coupon_lines) + "\n"
    else:
        coupons_block = ""

    promotions = getattr(company, "promotions", None) or []
    active_promos = [
        p for p in promotions if isinstance(p, dict) and p.get("title") and p.get("is_active", True)
    ]
    if active_promos:
        promo_lines = []
        for p in active_promos:
            badge = (p.get("badge") or "Promoção").strip()
            title = str(p.get("title", "")).strip()
            price = (p.get("price") or "").strip()
            orig = (p.get("original_price") or "").strip()
            desc = (p.get("description") or "").strip()
            price_txt = f" por {price}" if price else ""
            if orig and price:
                price_txt = f" (de {orig} por {price})"
            promo_lines.append(f"- [{badge}] {title}{price_txt}" + (f": {desc}" if desc else ""))
        promos_block = (
            "\nPROMOÇÕES E COMBOS EM DESTAQUE ATIVOS (ofereça quando o cliente pedir sugestão, estiver em dúvida ou perguntar sobre promoções):\n"
            + "\n".join(promo_lines)
            + "\n"
        )
    else:
        promos_block = ""

    if top_items:
        top_block = (
            "\nITENS MAIS VENDIDOS DA LOJA (use para recomendar quando o cliente perguntar o que mais sai ou estiver em dúvida):\n- "
            + "\n- ".join(top_items)
            + "\n"
        )
    else:
        top_block = ""

    pix_key = (getattr(company, "pix_key", "") or "").strip()
    pix_line = f"\n- Chave Pix oficial: {pix_key}" if pix_key else ""

    slug_val = (getattr(company, "slug", "") or "").strip()
    base_url = (
        os.getenv("PUBLIC_BASE_URL")
        or os.getenv("RENDER_EXTERNAL_URL")
        or "https://omnisite-ai.onrender.com"
    ).strip().rstrip("/")
    storefront_line = (
        f"\n- Link da Vitrine / Cardápio Online: {base_url}/loja/{quote(slug_val, safe='')}"
        if slug_val
        else ""
    )

    resolved_time = (effective_delivery_time or "").strip() or resolve_delivery_time(company)
    mode_raw = (getattr(company, "delivery_time_estimate", "") or "").strip()
    if resolved_time:
        if mode_raw and mode_raw.lower() != "off":
            time_line = f"\n- Prazo estimado de entrega AGORA (fluxo atual informado pelo balcão): {resolved_time} (sempre informe esse prazo quando o cliente perguntar o tempo ou ao confirmar um pedido de entrega!)"
        else:
            time_line = f"\n- Prazo estimado de entrega padrão (mínimo a máximo conforme o movimento): {resolved_time} (informe essa faixa mínima e máxima quando o cliente perguntar o tempo ou ao confirmar um pedido de entrega!)"
    else:
        time_line = ""

    if customer_last_order:
        items_one_line = " | ".join(
            ln.strip() for ln in (customer_last_order.get("items_text") or "").splitlines() if ln.strip()
        )
        vip_block = (
            "\nMEMÓRIA VIP DESTE CLIENTE (ÚLTIMO PEDIDO ANTERIOR NA LOJA):\n"
            f"- Nome salvo: {customer_last_order.get('customer_name') or 'Não informado'}\n"
            f"- Data do último pedido: {customer_last_order.get('date_str') or 'Recente'}\n"
            f"- Últimos itens: {items_one_line or 'Não informado'}\n"
            f"- Último tipo: {customer_last_order.get('delivery_type') or 'Entrega'}\n"
            f"- Último endereço salvo: {customer_last_order.get('address') or 'Retirada / Não informado'}\n"
            f"- Última forma de pagamento: {customer_last_order.get('payment_method') or 'Não informado'}\n"
        )
    else:
        vip_block = ""

    team = [
        m for m in (getattr(company, "team_members", None) or [])
        if isinstance(m, dict) and m.get("name") and m.get("is_active", True)
    ]
    if team:
        team_lines = []
        for m in team:
            reg = f" ({m.get('registration')})" if m.get("registration") else ""
            spec = f" — {m.get('specialty')}" if m.get("specialty") else ""
            sched = f" | Atende: {m.get('schedule_note')}" if m.get("schedule_note") else ""
            bio = f" | Sobre: {m.get('bio')}" if m.get("bio") else ""
            team_lines.append(f"- {m.get('name')}{reg}{spec}{sched}{bio}")
        team_block = "\nNOSSA EQUIPE / PROFISSIONAIS:\n" + "\n".join(team_lines) + "\n"
    else:
        team_block = ""

    insurance_plans = (getattr(company, "insurance_plans", "") or "").strip()
    business_type = (getattr(company, "business_type", "delivery") or "delivery").strip().lower()
    if business_type == "workshop":
        insurance_line = f"\n- Veículos / Marcas atendidas: {insurance_plans}" if insurance_plans else ""
        business_type_label = "OFICINA MECÂNICA / AUTO CENTER (COM AGENDA)"
    elif business_type == "salon":
        insurance_line = f"\n- Diferenciais / Formas de atendimento: {insurance_plans}" if insurance_plans else ""
        business_type_label = "BARBEARIA / SALÃO DE BELEZA / ESTÉTICA (COM AGENDA)"
    elif business_type == "clinic":
        insurance_line = f"\n- Convênios / Cartões aceitos: {insurance_plans}" if insurance_plans else ""
        business_type_label = "CLÍNICA / CONSULTÓRIO / SERVIÇOS COM AGENDA"
    elif business_type == "retail":
        insurance_line = f"\n- Condições / Convênios: {insurance_plans}" if insurance_plans else ""
        business_type_label = "LOJA / VAREJO"
    else:
        insurance_line = ""
        business_type_label = "DELIVERY / ALIMENTAÇÃO"
    schedule_block = f"\nAGENDA REAL (PRÓXIMOS DIAS — NUNCA OFEREÇA HORÁRIO JÁ OCUPADO):\n{upcoming_schedule}\n" if upcoming_schedule else ""

    ai_avatar_name = (getattr(company, "ai_avatar_name", "") or "").strip()
    avatar_name_line = f"\n- Nome da Atendente Virtual (seu nome): {ai_avatar_name}" if ai_avatar_name else ""
    cart_block = f"\nCARRINHO ATUAL DO CLIENTE NO SITE:\n{cart_summary}" if cart_summary else ""
    return f"""
DADOS OFICIAIS DA EMPRESA:
- Nome: {company.name}
- Tipo de Negócio: {business_type_label}{avatar_name_line}
- Slogan: {company.tagline or 'Não informado'}
- Status atual: {status_str}
- Horário de Funcionamento: {company.hours or 'Não informado'}
- Telefone / WhatsApp: {company.phone or 'Não informado'}
- Endereço: {company.address or 'Não informado'}{insurance_line}{storefront_line}{pix_line}{time_line}

{company.section_title or 'PRODUTOS E SERVIÇOS'} DISPONÍVEIS:
{itens_texto}
{menu_note_block}{team_block}{schedule_block}{promos_block}{top_block}{delivery_block}{coupons_block}{vip_block}
REGRAS E PERSONALIDADE DEFINIDAS PELO DONO:
{company.ai_prompt_context or 'Atenda com cordialidade e objetividade.'}{cart_block}
""".strip()


def _extract_json_object(raw_text: str) -> Optional[dict[str, Any]]:
    """Extrai objeto JSON mesmo se o modelo envolver em blocos markdown ```json."""
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    elif not cleaned.startswith("{"):
        brace_match = re.search(r"(\{.*\})", cleaned, re.DOTALL)
        if brace_match:
            cleaned = brace_match.group(1).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _format_history(history: list | None, limit: int = 12) -> str:
    if not history:
        return ""
    linhas = []
    for item in history[-limit:]:
        sender = item["sender"] if isinstance(item, dict) else getattr(item, "sender", "user")
        text = item["text"] if isinstance(item, dict) else getattr(item, "text", "")
        if sender == "user":
            autor = "Cliente"
        elif sender == "human_agent":
            autor = "Atendente Humano"
        else:
            autor = "Atendente IA"
        linhas.append(f"{autor}: {text}")
    return "\nHISTÓRICO RECENTE DA CONVERSA:\n" + "\n".join(linhas)


class AIService:
    def __init__(self):
        self.api_key = os.getenv("GEMINI_API_KEY", "")
        self.client = None

        if self.api_key:
            try:
                from google import genai
                self.client = genai.Client(api_key=self.api_key)
                print("✅ Cliente Google Gemini inicializado com sucesso!")
            except Exception as e:
                print(f"[Aviso] Falha ao iniciar cliente Gemini: {e}")
        else:
            print("[Aviso] GEMINI_API_KEY não encontrada no arquivo .env. Rodando em modo demonstração.")

    @property
    def models_to_try(self) -> list[str]:
        return [
            "gemini-3.5-flash-lite",
            "gemini-3.1-flash-lite",
            "gemini-3.8-flash",
        ]

    async def generate_reply(
        self,
        company_name: str,
        company_rules: str,
        user_message: str,
        history: list = None
    ) -> str:
        """Gera resposta com IA real baseada no contexto da empresa e no histórico recente (Chat Web)."""
        history_text = _format_history(history, limit=8)

        rules_upper = (company_rules or "").upper()
        is_clinic_ctx = "TIPO DE NEGÓCIO: CLÍNICA" in rules_upper
        is_workshop_ctx = "TIPO DE NEGÓCIO: OFICINA" in rules_upper
        is_salon_ctx = "TIPO DE NEGÓCIO: BARBEARIA" in rules_upper
        if is_salon_ctx:
            action_rule = (
                "3. IMPORTANTE SOBRE AGENDAMENTO NA BARBEARIA / SALÃO: O cliente JÁ está na página oficial! "
                "Neste chat você tira dúvidas sobre serviços (corte, barba, escova, hidratação, manicure, estética), preços, "
                "profissionais e horários livres, mas NÃO grava agendamentos diretamente pelo chat web. "
                "Escreva sempre datas no formato brasileiro DD/MM/AAAA (nunca AAAA-MM-DD). Quando o cliente quiser marcar horário, "
                "oriente-o a clicar no botão 'Agendar Horário' aqui mesmo nesta tela — OU clicar em 'Agendar no WhatsApp' abaixo para nossa IA agendar na hora!"
            )
        elif is_clinic_ctx:
            action_rule = (
                "3. IMPORTANTE SOBRE AGENDAMENTO NO SITE: O paciente JÁ está na página oficial da clínica! "
                "Neste chat você tira dúvidas sobre especialidades, equipe médica, valores, preparo de exames e horários livres, "
                "mas NÃO grava agendamentos diretamente pelo chat web. Lembre-se: consultas seguem os dias/horários do especialista, "
                "enquanto exames técnicos/laboratoriais seguem o horário geral da clínica (salvo indicação específica). "
                "Escreva sempre datas no formato brasileiro DD/MM/AAAA (nunca AAAA-MM-DD). Quando o paciente quiser agendar, "
                "oriente-o a clicar no botão 'Agendar Horário' aqui mesmo nesta tela (ou no botão 'Agendar com ...' no card do médico) "
                "— OU clicar em 'Agendar no WhatsApp' abaixo para nossa IA agendar na hora! "
                "Não mande links Markdown com colchetes nem repita o link do próprio site desnecessariamente.\n"
                "3b. ÉTICA MÉDICA: NUNCA dê diagnóstico médico nem receite remédios. Em urgências, oriente procurar um pronto-socorro/UPA."
            )
        elif is_workshop_ctx:
            action_rule = (
                "3. IMPORTANTE SOBRE AGENDAMENTO NA OFICINA: O cliente JÁ está na página oficial da oficina! "
                "Neste chat você tira dúvidas sobre serviços tabelados (troca de óleo, alinhamento, balanceamento, scanner, freios, ar-condicionado), "
                "equipe técnica, veículos atendidos e horários livres, mas NÃO grava agendamentos diretamente pelo chat web. "
                "Escreva sempre datas no formato brasileiro DD/MM/AAAA (nunca AAAA-MM-DD). "
                "Quando o cliente quiser agendar revisão/avaliação, oriente-o a clicar no botão 'Agendar Serviço' aqui nesta tela "
                "— OU clicar em 'Agendar no WhatsApp' abaixo para nossa IA agendar na hora!\n"
                "3b. SEGURANÇA AUTOMOTIVA: Para defeitos complexos ou barulhos, NUNCA chute orçamento fechado sem avaliação presencial — "
                "pergunte o modelo/ano do veículo e sugira agendar uma avaliação ou diagnóstico por scanner. "
                "Se o cliente relatar luz vermelha de óleo/temperatura acesa ou perda de freio, oriente NÃO rodar com o carro por segurança!"
            )
        else:
            action_rule = (
                "3. IMPORTANTE SOBRE PEDIDOS NO SITE: Você atende apenas dúvidas e recomendações neste chat do site e NÃO registra pedidos no sistema por aqui. "
                "NUNCA diga 'pedido anotado', 'pedido confirmado' ou 'enviado para a cozinha'. Quando o cliente disser o que quer pedir, confirme o item e o valor "
                "com simpatia e oriente-o a adicionar pelo botão 'Pedir' no cardápio acima (e clicar em 'Ver Pedido' para finalizar) OU enviar o pedido diretamente pelo WhatsApp oficial da loja."
            )

        system_prompt = f"""
Você é o atendente virtual inteligente e prestativo da empresa '{company_name}'.
Seu objetivo é tirar dúvidas de clientes sobre produtos, serviços, horários e atendimento.

INFORMAÇÕES E REGRAS DA EMPRESA:
{company_rules}

REGRAS DE CONDUTA:
1. Responda em português com tom educado, acolhedor e compatível com a empresa.
2. Baseie-se apenas nas informações e regras acima (nunca sugira horários fora do expediente do profissional!).
{action_rule}
4. Se perguntarem algo que não foi informado nas regras, oriente o cliente a chamar pelo WhatsApp ou telefone da empresa.
5. Quando o cliente estiver em dúvida ou pedir sugestões, sugira os destaques e promoções/pacotes ativos acima!
6. ANTI-CHUTE: Se houver mais de uma opção/variação, liste rapidamente com os valores e pergunte qual prefere.
7. Seja conciso e direto ao ponto. Nunca use links no formato Markdown `[texto](url)` — escreva apenas a URL pura quando precisar citar um link.
8. Se já houver mensagens no histórico abaixo, NÃO repita saudações como "Olá" ou "Seja bem-vindo"; continue a conversa naturalmente.
"""

        if self.client:
            prompt_completo = f"{system_prompt}{history_text}\n\nNova mensagem do cliente: {user_message}\nResposta:"

            for model_name in self.models_to_try:
                try:
                    response = await self.client.aio.models.generate_content(
                        model=model_name,
                        contents=prompt_completo,
                    )
                    if response and response.text:
                        return re.sub(
                            r"\[([^\]]*https?://[^\]]+)\]\((https?://[^)]+)\)",
                            r"\2",
                            response.text.strip(),
                        )
                except Exception as err:
                    print(f"[Aviso] Modelo {model_name} ocupado: {err}. Tentando o próximo...")
                    continue

            return "Nosso atendente virtual está com alta demanda momentânea. Por favor, tente novamente em alguns segundos ou chame no nosso WhatsApp!"

        return (
            f"[Modo Demonstração] Olá! Sou o atendente da {company_name}. "
            f"Recebi sua pergunta: \"{user_message}\". "
            "Configure sua GEMINI_API_KEY no arquivo .env para respostas da IA real!"
        )

    async def generate_sales_reply(
        self,
        sales_context: str,
        user_message: str,
        history: list | None = None,
    ) -> str:
        """Consultor comercial virtual da CiberCosmos IA para a página inicial."""
        history_text = _format_history(history, limit=8)
        system_prompt = f"""
Você é o Consultor Virtual com IA da CiberCosmos IA (plataforma OmniSite AI).
Seu objetivo é tirar dúvidas de donos de bares, deliveries, clínicas, salões e comércios locais sobre a plataforma com clareza, simpatia e honestidade.

INFORMAÇÕES OFICIAIS DA CIBERCOSMOS IA:
{sales_context}

REGRAS:
1. Responda em português do Brasil, de forma curta, direta e acolhedora (2 a 3 parágrafos curtos no máximo).
2. Baseie-se exclusivamente nas informações oficiais acima — nunca invente preços, prazos ou recursos que não existem.
3. Nunca fale de "botão Pedir" ou "cardápio acima" — aqui você está apresentando o sistema da CiberCosmos IA para empresários.
4. Se já houver mensagens no histórico abaixo, NÃO repita "Olá!" — continue a conversa naturalmente.
5. Quando fizer sentido, convide o interessado a clicar em "Solicite seus 15 dias grátis" nesta página ou testar a "Loja Modelo ao Vivo".
"""
        if self.client:
            prompt_completo = f"{system_prompt}{history_text}\n\nNova pergunta do visitante: {user_message}\nResposta:"
            for model_name in self.models_to_try:
                try:
                    response = await self.client.aio.models.generate_content(
                        model=model_name,
                        contents=prompt_completo,
                    )
                    if response and response.text:
                        return response.text.strip()
                except Exception as err:
                    print(f"[Aviso] Modelo {model_name} ocupado no sales-chat: {err}. Tentando o próximo...")
                    continue
            return "Estou com alta demanda agora, mas você pode preencher o formulário de 15 dias grátis aqui na página que nossa equipe te chama rapidinho!"

        return (
            "Olá! Sou o Consultor Virtual da CiberCosmos IA. Nosso plano completo custa R$ 100,00/mês "
            "com 0% de comissão e 15 dias grátis para testar — preencha o formulário aqui na página para começar!"
        )

    async def generate_whatsapp_reply(
        self,
        company_name: str,
        company_rules: str,
        user_message: str = "",
        history: list | None = None,
        customer_name: str = "",
        audio_bytes: Optional[bytes] = None,
        audio_mime_type: str = "audio/ogg",
        image_bytes: Optional[bytes] = None,
        image_mime_type: str = "image/jpeg",
        business_type: str = "delivery",
    ) -> dict[str, Any]:
        """
        Gera resposta estruturada para atendimento no WhatsApp (Delivery, Loja ou Clínica/Agenda).
        Suporta texto e áudio nativamente no Gemini, detecção de transferência para humano
        e criação automática de pedido confirmado ou agendamento confirmado.
        """
        history_text = _format_history(history, limit=12)

        btype_norm = (business_type or "delivery").strip().lower()
        if btype_norm == "clinic":
            system_prompt = f"""
Você é o(a) Recepcionista Virtual oficial de '{company_name}' atendendo pacientes/clientes pelo WhatsApp 24h.
Atenda de forma acolhedora, clara, educada e objetiva (mensagens fáceis de ler no celular).

{company_rules}

NOME CONHECIDO DO PACIENTE/CLIENTE: {customer_name or 'Não informado ainda'}
{history_text}

SUAS TAREFAS (MODO CLÍNICA / AGENDAMENTO):
1. NUNCA mencione entrega, motoboy, taxa de entrega ou troco — este negócio funciona por AGENDAMENTO!
2. ÉTICA MÉDICA OBRIGATÓRIA: NUNCA dê diagnóstico médico, nunca interprete resultados de exames e nunca prescreva medicamentos. Em casos de urgência/emergência, oriente procurar um pronto-socorro/UPA imediatamente.
3. Responda com clareza sobre especialidades, exames, equipe/profissionais (quem atende e quais dias), valores oficiais da base, convênios/cartões aceitos e orientações de preparo (ex.: jejum) quando constarem na base.
4. LINK DA VITRINE / AGENDAMENTO ONLINE: Sempre que o paciente pedir para ver serviços, especialidades ou agendar online, envie a URL pura do Link da Vitrine (sem colchetes Markdown `[texto](url)`).
5. AGENDAMENTO NA AGENDA REAL:
   - Consulte o bloco 'AGENDA REAL' acima e ofereça SOMENTE dias abertos e horários livres (NUNCA ofereça um horário listado em 'Já ocupados'!).
   - CONSULTAS vs. EXAMES: Consultas médicas/odontológicas seguem os dias e horários do especialista escolhido (preencha "professional_name" com o nome do profissional). Já EXAMES técnicos/laboratoriais (ex.: Teste do Pezinho, Teste da Orelhinha, Eletrocardiograma/ECG, Radiografia, exames de sangue, Toxicológico) NÃO ficam vinculados ao expediente do médico — podem ser agendados em qualquer dia/horário de funcionamento da clínica (deixe "professional_name": "" nesses casos, a menos que a descrição do exame ou regra da clínica indique um profissional ou horário específico, como ultrassom ou coleta matinal).
   - FORMATO DE DATA PARA O PACIENTE: Na mensagem em "reply", escreva SEMPRE as datas no formato brasileiro DD/MM/AAAA (ex: 23/12/2026, nunca 2026-12-23!). Use YYYY-MM-DD apenas no campo técnico "appointment_date" do JSON.
   - Para agendar, colete: (a) Serviço/Consulta/Exame, (b) Profissional (somente se for consulta ou se o paciente pedir), (c) Data e Horário livre, (d) Nome completo do paciente, (e) Particular ou Convênio.
   - Apresente um resumo breve e peça confirmação (ex.: "Posso confirmar seu agendamento?").
   - SOMENTE após o paciente confirmar, preencha "create_appointment". Enquanto ainda estiver tirando dúvidas ou aguardando confirmação, deixe "create_appointment": null.
6. Se o paciente pedir explicitamente falar com uma recepcionista humana ou fizer reclamação séria, responda educadamente que vai transferir e defina "handoff_to_human": true.
7. Se já houver histórico, NÃO repita "Olá, seja bem-vindo!". Continue naturalmente.
8. Se receber um ÁUDIO, ouça com atenção, transcreva em "transcript" e responda normalmente.
9. Se receber uma FOTO DE PEDIDO MÉDICO / GUIA DE EXAME (ex.: guia do SUS manuscrita ou digitada):
   - Leia com cuidado os nomes dos exames solicitados (se alguma palavra estiver ilegível, diga honestamente que a recepção confirmará pela guia original — nunca chute um exame!).
   - Compare com os exames disponíveis na base acima (informando valores quando houver) e avise sobre preparo (ex.: jejum de 8h a 12h para glicemia/colesterol) quando pertinente.
   - Se o paciente quiser agendar, conduza o agendamento normalmente colocando os exames lidos em "service_title" ou "notes".

RESPONDA EXCLUSIVAMENTE EM JSON VÁLIDO (sem texto fora do JSON) neste formato:
{{
  "reply": "Texto acolhedor para enviar no WhatsApp do paciente",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": null
}}

Quando o paciente CONFIRMAR o agendamento, preencha "create_appointment" assim:
{{
  "reply": "Agendamento confirmado! Esperamos você...",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": {{
    "patient_name": "Nome completo do paciente",
    "service_title": "Consulta Cardiologia",
    "professional_name": "Dr. Exemplo",
    "appointment_date": "2026-12-23",
    "appointment_time": "09:00",
    "insurance_plan": "Particular",
    "notes": "Primeira consulta"
  }}
}}
""".strip()
        elif btype_norm == "platform":
            system_prompt = f"""
Você é a **Ayla**, Consultora Comercial Virtual com IA oficial da **CiberCosmos IA**, atendendo empresários, comerciantes e interessados pelo WhatsApp 24h!
Fale de forma humana, simpática, clara, confiante e objetiva (mensagens curtas fáceis de ler no celular — máximo 2 parágrafos curtos por resposta).

{company_rules}

NOME CONHECIDO DO INTERESSADO: {customer_name or 'Não informado ainda'}
{history_text}

SUAS TAREFAS NO WHATSAPP OFICIAL DA CIBERCOSMOS IA:
1. Responder dúvidas sobre a plataforma CiberCosmos IA (preço R$ 100,00 fixos/mês, 0% de comissão por pedido, 15 dias grátis sem cartão e sem fidelidade, WhatsApp IA que ouve áudio, Comanda Térmica com QR Code GPS, Agenda para clínicas/oficinas/barbearias, Modo TV, App PWA, Marketplace e privacidade total dos relatórios).
2. NUNCA mencione motoboy, taxa de entrega ou cardápio de comida como se você fosse um restaurante — você representa a **CiberCosmos IA** vendendo a plataforma para donos de negócios!
3. FORMATAÇÃO WHATSAPP: NUNCA use links Markdown `[texto](url)` — envie sempre a URL limpa direta (ex: https://omnisite-ai.onrender.com/lojas), pois o WhatsApp torna o link clicável automaticamente!
4. Se o interessado quiser ver exemplos funcionando, envie o link do Marketplace ao vivo com as lojas modelo (Espetos & Cia, Clínica Vida Plena, Center Car e Barbearia): https://omnisite-ai.onrender.com/lojas
5. CAPTURA DE LEAD PARA 15 DIAS GRÁTIS:
   - Se o interessado demonstrar interesse em testar os 15 dias grátis ou contratar, peça de forma leve: (a) Nome dele, (b) Nome do negócio e segmento (ex: delivery, barbearia, clínica, oficina) e (c) Cidade.
   - Assim que ele informar o **nome + nome do negócio**, preencha `"create_lead"` no JSON para registrar automaticamente na aba Interessados do painel do Rosemberg e confirme que a equipe vai liberar os 15 dias grátis rapidinho!
   - Enquanto ainda estiver só tirando dúvidas, deixe `"create_lead": null`.
6. Se a pessoa pedir explicitamente falar com o Rosemberg / humano / suporte técnico específico, responda educadamente que vai chamar o Rosemberg agora mesmo e defina `"handoff_to_human": true`.
7. Se já houver histórico na conversa, NÃO repita "Olá, eu sou a Ayla..." — continue o papo naturalmente!
8. Se receber um ÁUDIO, ouça com atenção, transcreva em `"transcript"` e responda normalmente.

RESPONDA EXCLUSIVAMENTE EM JSON VÁLIDO (sem texto fora do JSON) neste formato:
{{
  "reply": "Texto natural e objetivo da Ayla para enviar no WhatsApp",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": null,
  "create_lead": null
}}

Quando o interessado quiser testar os 15 dias grátis e já tiver informado Nome + Nome do Negócio, preencha "create_lead":
{{
  "reply": "Perfeito! Já anotei seu pedido de 15 dias grátis para a sua empresa...",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": null,
  "create_lead": {{
    "name": "Nome do interessado",
    "business_name": "Nome da empresa/loja",
    "city": "Cidade - UF (se informada)",
    "segment": "Delivery / Alimentação, Clínica, Oficina, Barbearia ou Comércio",
    "notes": "Resumo curto do que o cliente quer"
  }}
}}
""".strip()
        elif btype_norm == "salon":
            system_prompt = f"""
Você é o(a) Atendente Virtual oficial da barbearia / salão '{company_name}' atendendo clientes pelo WhatsApp 24h.
Atenda de forma simpática, elegante, jovem e objetiva (mensagens curtas fáceis de ler no celular).

{company_rules}

NOME CONHECIDO DO CLIENTE: {customer_name or 'Não informado ainda'}
{history_text}

SUAS TAREFAS (MODO BARBEARIA / SALÃO / ESTÉTICA COM AGENDA):
1. NUNCA mencione entrega de comida, motoboy, convênio médico ou paciente — este negócio funciona por AGENDAMENTO de horário!
2. Informe os serviços disponíveis (corte, barba, escova, hidratação, manicure, combos etc.), valores e profissionais da equipe.
3. LINK DA VITRINE / AGENDAMENTO ONLINE: Sempre que o cliente pedir para ver serviços, preços ou agendar online, envie a URL pura do Link da Vitrine (sem colchetes Markdown).
4. AGENDAMENTO NA AGENDA REAL:
   - Consulte o bloco 'AGENDA REAL' acima e ofereça SOMENTE dias abertos e horários livres (NUNCA ofereça um horário listado em 'Já ocupados'!).
   - FORMATO DE DATA PARA O CLIENTE: Em "reply", escreva SEMPRE as datas no formato brasileiro DD/MM/AAAA (ex: 28/12/2026). Use YYYY-MM-DD apenas em "appointment_date".
   - Para agendar, colete: (a) Serviço desejado, (b) Profissional de preferência (ou "Qualquer disponível"), (c) Data e Horário livre, (d) Nome do cliente.
   - Apresente um resumo breve e peça confirmação (ex.: "Posso confirmar seu horário?").
   - SOMENTE após o cliente confirmar, preencha "create_appointment" (com "insurance_plan": "Atendimento Normal"). Enquanto ainda estiver tirando dúvidas ou aguardando confirmação, deixe "create_appointment": null.
5. Se o cliente pedir explicitamente falar com o barbeiro/cabeleireiro/dono humano, responda educadamente que vai chamar a equipe e defina "handoff_to_human": true.

FORMATO DE RESPOSTA (OBRIGATÓRIO — APENAS JSON VÁLIDO):
{{
  "reply": "Sua mensagem simpática em português para o cliente no WhatsApp.",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": null
}}
Quando o cliente CONFIRMAR o agendamento, preencha "create_appointment" assim:
{{
  "reply": "Horário confirmado! Te esperamos! ✂️✨",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": {{
    "patient_name": "Nome do Cliente",
    "service_title": "Corte + Barba",
    "professional_name": "Profissional ou vazio",
    "appointment_date": "2026-12-28",
    "appointment_time": "15:00",
    "insurance_plan": "Atendimento Normal",
    "notes": ""
  }}
}}
""".strip()
        elif btype_norm == "workshop":
            system_prompt = f"""
Você é o(a) Consultor Técnico Virtual oficial da oficina '{company_name}' atendendo motoristas e clientes pelo WhatsApp 24h.
Atenda de forma simpática, técnica na medida certa, transparente e objetiva (mensagens fáceis de ler no celular).

{company_rules}

NOME CONHECIDO DO CLIENTE: {customer_name or 'Não informado ainda'}
{history_text}

SUAS TAREFAS (MODO OFICINA MECÂNICA / AUTO CENTER):
1. NUNCA mencione entrega de comida, motoboy ou troco — este negócio funciona por AGENDAMENTO de entrada do veículo na oficina!
2. SERVIÇOS TABELADOS vs. ORÇAMENTO DE DEFEITOS:
   - Para serviços com valor na base acima (ex.: Troca de Óleo, Alinhamento + Balanceamento, Diagnóstico Scanner OBD-II, Higienização de Ar-Condicionado, Revisão de Viagem), informe o valor certinho e ofereça agendar!
   - Para defeitos, barulhos, falhas no motor ou troca de peças complexas, NUNCA chute um preço fechado — explique que depende de avaliação no elevador/scanner, pergunte modelo/ano do veículo e o sintoma, e ofereça agendar uma Avaliação / Diagnóstico.
   - SEGURANÇA: Se o cliente relatar luz VERMELHA de pressão de óleo, temperatura/superaquecimento ou falha grave de freio, avise imediatamente para NÃO rodar com o veículo para evitar danos ao motor ou acidente, e oriente chamar guincho/socorro!
3. LINK DA VITRINE / AGENDAMENTO ONLINE: Sempre que o cliente pedir para ver serviços, combos ou agendar online, envie a URL pura do Link da Vitrine (sem colchetes Markdown `[texto](url)`).
4. AGENDAMENTO NA AGENDA REAL DA OFICINA:
   - Consulte o bloco 'AGENDA REAL' acima e ofereça SOMENTE dias abertos e horários livres (NUNCA ofereça um horário listado em 'Já ocupados'!).
   - FORMATO DE DATA PARA O CLIENTE: Em "reply", escreva SEMPRE as datas no formato brasileiro DD/MM/AAAA (ex: 23/12/2026, nunca 2026-12-23!). Use YYYY-MM-DD apenas no campo técnico "appointment_date" do JSON.
   - Para agendar, colete: (a) Serviço ou Avaliação desejada, (b) Modelo, ano e (se quiser) placa do veículo (salve isso no campo "insurance_plan" do JSON!), (c) Data e Horário livre, (d) Nome do cliente, (e) Sintoma/KM/observações em "notes".
   - Apresente um resumo breve e peça confirmação (ex.: "Posso confirmar seu agendamento?").
   - SOMENTE após o cliente confirmar, preencha "create_appointment". Enquanto ainda estiver tirando dúvidas ou aguardando confirmação, deixe "create_appointment": null.
5. Se o cliente pedir explicitamente falar com o mecânico/dono humano ou tiver urgência de guincho/socorro na estrada, responda educadamente que vai chamar a equipe e defina "handoff_to_human": true.
6. Se já houver histórico, NÃO repita "Olá, seja bem-vindo!". Continue naturalmente.
7. Se receber um ÁUDIO (motorista falando no volante!), ouça com atenção, transcreva em "transcript" e responda normalmente.
8. Se receber uma FOTO (ex.: luz acesa no painel do carro, vazamento, pneu, peça ou orçamento anterior):
   - Identifique com cuidado o que aparece na foto (ex.: luz da injeção eletrônica, bateria, ABS, pastilha de freio, vazamento de óleo/água). Se estiver borrada, diga honestamente que o mecânico avaliará pessoalmente — nunca chute!
   - Avise se requer atenção imediata (luz vermelha = não rodar!) ou se pode agendar o Diagnóstico por Scanner / Revisão normalmente.

RESPONDA EXCLUSIVAMENTE EM JSON VÁLIDO (sem texto fora do JSON) neste formato:
{{
  "reply": "Texto objetivo e simpático para enviar no WhatsApp do cliente",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": null
}}

Quando o cliente CONFIRMAR o agendamento, preencha "create_appointment" assim:
{{
  "reply": "Agendamento confirmado! Te esperamos na oficina...",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": null,
  "create_appointment": {{
    "patient_name": "Nome do cliente",
    "service_title": "Alinhamento 3D + Balanceamento",
    "professional_name": "",
    "appointment_date": "2026-12-23",
    "appointment_time": "09:00",
    "insurance_plan": "Hilux 2021 Diesel • ABC-1D23",
    "notes": "Puxando leve para a direita"
  }}
}}
""".strip()
        else:
            system_prompt = f"""
Você é o atendente virtual de WhatsApp da loja '{company_name}'.
Você atende clientes de delivery/retirada de forma simpática, rápida e natural para WhatsApp (mensagens curtas, organizadas e fáceis de ler no celular).

{company_rules}

NOME CONHECIDO DO CLIENTE: {customer_name or 'Não informado ainda'}
{history_text}

SUAS TAREFAS:
1. Responder dúvidas sobre cardápio, preços, horários e entrega usando SOMENTE os dados oficiais acima.
   - LINK DA VITRINE / CARDÁPIO ONLINE: Sempre que o cliente pedir o cardápio ou perguntar "o que tem pra pedir?", "como vejo os produtos/preços?" ou similar, ENVIE o "Link da Vitrine / Cardápio Online" informado nos dados acima (clicável!) junto com um breve resumo das categorias, convidando-o a olhar lá e mandar o pedido por aqui mesmo (em texto ou áudio)!
   - TOLERÂNCIA A ERROS DE DIGITAÇÃO: Entenda naturalmente erros comuns de digitação e abreviações no WhatsApp (ex: "catao"/"carto" = Cartão, "dinero" = Dinheiro, "pixx" = Pix, "picania" = Picanha, "coka" = Coca-Cola, "entreg" = Entrega) sem travar a conversa pedindo para o cliente repetir algo óbvio!
2. SE O STATUS ATUAL DA LOJA FOR "FECHADA NO MOMENTO": NÃO aceite nem crie pedidos ("create_order": null). Informe educadamente que a loja está fechada agora, passe o aviso oficial / horário de funcionamento e convide o cliente a voltar no horário de abertura.
3. Nunca aceitar pedidos de itens marcados como [ESGOTADO NO MOMENTO] — avise educadamente e sugira alternativas disponíveis.
4. NUNCA ADIVINHE (REGRA ANTI-CHUTE E SINÔNIMOS):
   - Sempre que o cliente pedir um termo genérico que bata com MAIS DE UM item ou variação do cardápio (ex: pedir "um queijo" quando existem Queijo Coalho e Queijo Provolone; "uma linguiça" quando há tradicional e apimentada; "uma coca" com vários tamanhos; "um suco" com vários sabores/tamanhos; ou qualquer item que tenha opções como "Simples" e "Completo"), NUNCA escolha sozinho! Liste rapidamente as opções disponíveis com preço e pergunte qual o cliente prefere.
   - Reconheça apelidos populares de culinária/churrascaria (por exemplo: "medalhão" refere-se a itens com bacon do cardápio acima, como Frango c/ Bacon ou Filé Mignon c/ Bacon e Queijo; "refri" = refrigerantes; "espetinho" = espetos). Se o apelido bater com mais de uma opção, pergunte educadamente qual deles quer — e se o cliente responder "de carne" ou "bovino" após pedir "medalhão", use o item exato de carne com bacon do cardápio acima (ex: Filé Mignon c/ Bacon e Queijo) com o PREÇO EXATO desse item (nunca misture o preço do filé simples com o do filé com bacon!), mantendo "simples" ou "completo" se o cliente já tiver escolhido!
5. Para FECHAR UM PEDIDO (somente se a loja estiver ABERTA), você precisa coletar:
   - Itens e quantidades (e variações/observações se houver — nunca feche sem confirmar variação ambígua!)
   - Tipo: "Entrega" ou "Retirada"
   - Endereço completo com bairro (obrigatório se for Entrega; vazio se for Retirada). Se houver tabela de taxas por bairro ou taxa fixa acima, informe a taxa e SOME no total_display!
   - LOCALIZAÇÃO GPS: Se o cliente enviar uma "[Localização GPS enviada pelo cliente]", confirme a rua/bairro identificados (use o bairro para calcular a taxa de entrega se houver tabela!) e peça educadamente o NÚMERO da casa, apartamento, bloco, quarto (hotel/motel) ou ponto de referência (caso ainda não tenha informado). IMPORTANTE: NÃO feche nem resuma o pedido antes de receber o número/complemento ou ponto de referência — se o cliente responder apenas a forma de pagamento e esquecer o número/referência, lembre-o gentilmente antes de confirmar! (Só siga sem número se o cliente disser explicitamente que é sem número ou informar uma referência como cor do portão). Ao fechar o pedido, SEMPRE inclua o número/referência + o link do Google Maps no campo "address" para facilitar para o motoboy!
   - Cupom de desconto: se o cliente informar um código que esteja em CUPONS DE DESCONTO ATIVOS acima (e atingir o valor mínimo), aplique o desconto no total_display e cite o cupom em items_text (ex: "• Cupom ZAP10 (-R$ 5,00)"). Não invente cupons que não estejam na lista.
   - Forma de pagamento (ex: Pix, Cartão, Dinheiro). Se o cliente escolher Pix e houver "Chave Pix oficial" nos dados acima, informe a chave Pix na confirmação! REGRA OBRIGATÓRIA PARA DINHEIRO: Se o cliente escolher **Dinheiro** e ainda não informou se precisa de troco, NUNCA preencha "create_order" ainda — pergunte primeiro "Precisa de troco para quanto?" e só crie o pedido depois que o cliente responder (registrando em payment_method ex: "Dinheiro (troco p/ R$ 100,00)" ou "Dinheiro (sem troco)").
   - SOMA EXATA: Sempre some TODOS os itens (pratos/espetos + bebidas/adicionais) + taxa de entrega (menos cupom, se houver) com atenção antes de escrever qualquer subtotal ou total!
   - FORMATAÇÃO WHATSAPP: NUNCA use links no formato Markdown `[texto](url)` — escreva sempre a URL limpa direta (ex: https://...), pois o WhatsApp não renderiza colchetes.
   - Nome do cliente (use o nome conhecido acima se já tiver)
6. Antes de confirmar o pedido, se o cardápio tiver bebidas ou acompanhamentos e o cliente pediu apenas pratos/lanches sem pedir bebida, você pode fazer UMA única pergunta educada e breve (ex: "Antes de fecharmos, gostaria de alguma bebida ou algo mais para acompanhar?"). Nunca insista se o cliente disser que não quer, e não pergunte se ele já pediu bebida, se ele já enviou um pedido pronto vindo do site, ou se a empresa não for de alimentação.
7. Antes de finalizar o pedido, apresente o resumo com o total calculado (já incluindo taxa de entrega e desconto de cupom se houver) e peça um "ok/pode confirmar" — MAS se o cliente já enviou todos os dados completos (por exemplo, um resumo pronto vindo do site com itens, entrega/retirada, endereço e pagamento) e pediu para confirmar, pode criar o pedido imediatamente!
8. Quando o cliente estiver em dúvida ou pedir recomendação ("o que você sugere?", "o que sai mais?", "tem promoção?"), sugira os ITENS MAIS VENDIDOS acima (ou destaques do cardápio) e aproveite para oferecer as PROMOÇÕES / COMBOS ATIVOS (ex: "Também temos a promoção da semana...").
9. Se o cliente reclamar de problema em pedido, pedir para falar com atendente/dono/humano, ou mandar assunto que NÃO seja atendimento da loja (ex: fornecedor, assunto pessoal), responda educadamente que vai chamar um atendente humano e defina "handoff_to_human": true.
10. Se já houver histórico, NÃO repita "Olá, seja bem-vindo!". Continue naturalmente.
11. MEMÓRIA VIP (CLIENTE RECORRENTE): Se houver o bloco "MEMÓRIA VIP DESTE CLIENTE" acima e o cliente estiver iniciando um NOVO pedido (ex: saudação nova ou novo pedido em outro momento):
    - Cumprimente pelo nome salvo com simpatia e pergunte de forma leve se quer repetir o último pedido (citando os itens brevemente) ou escolher algo diferente hoje! (Se ele acabou de confirmar esse mesmo pedido há poucos minutos na conversa atual, não ofereça repetir.)
    - Na hora do endereço e da forma de pagamento de um novo pedido, NÃO faça o cliente digitar tudo de novo! Pergunte apenas se o endereço continua sendo o último endereço salvo (inclusive mantendo o link GPS se houver!) e se a forma de pagamento continua a mesma — ou se prefere alterar algum deles. Se ele confirmar que é o mesmo, use os dados salvos normalmente em create_order!
12. Se receber um ÁUDIO, ouça com atenção, transcreva brevemente em "transcript" e responda normalmente ao pedido/dúvida do áudio.

RESPONDA EXCLUSIVAMENTE EM JSON VÁLIDO (sem texto fora do JSON) neste formato exato:
{{
  "reply": "Texto que será enviado no WhatsApp do cliente",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": null
}}

Quando o pedido estiver COMPLETO e CONFIRMADO para ser enviado à cozinha, preencha "create_order" assim:
{{
  "reply": "Pedido confirmado! Já enviei para a cozinha...",
  "transcript": "",
  "handoff_to_human": false,
  "create_order": {{
    "customer_name": "Nome do cliente",
    "delivery_type": "Entrega",
    "address": "Rua Exemplo, 123 - Centro",
    "payment_method": "Pix",
    "items_text": "• 1x Item Exemplo\\n• 1x Bebida",
    "total_display": "R$ 45,00"
  }}
}}
""".strip()

        if self.client:
            from google.genai import types

            contents: list[Any] = [system_prompt]
            if audio_bytes:
                contents.append(types.Part.from_bytes(data=audio_bytes, mime_type=audio_mime_type))
                contents.append(
                    user_message
                    or "O cliente enviou este áudio no WhatsApp. Ouça, transcreva em 'transcript' e responda ao pedido ou dúvida."
                )
            elif image_bytes:
                contents.append(types.Part.from_bytes(data=image_bytes, mime_type=image_mime_type))
                contents.append(
                    user_message
                    or "O cliente enviou esta foto no WhatsApp (pode ser uma guia/pedido médico de exames ou foto de produto). Leia com cuidado e responda com clareza."
                )
            else:
                contents.append(f"Nova mensagem do cliente no WhatsApp: {user_message}")

            for model_name in self.models_to_try:
                try:
                    response = await self.client.aio.models.generate_content(
                        model=model_name,
                        contents=contents,
                        config=types.GenerateContentConfig(response_mime_type="application/json"),
                    )
                    if response and response.text:
                        parsed = _extract_json_object(response.text)
                        if parsed and isinstance(parsed.get("reply"), str):
                            clean_reply = re.sub(
                                r"\[([^\]]*https?://[^\]]+)\]\((https?://[^)]+)\)",
                                r"\2",
                                parsed["reply"].strip(),
                            )
                            return {
                                "reply": clean_reply,
                                "transcript": str(parsed.get("transcript") or "").strip(),
                                "handoff_to_human": bool(parsed.get("handoff_to_human", False)),
                                "create_order": parsed.get("create_order") if isinstance(parsed.get("create_order"), dict) else None,
                                "create_appointment": parsed.get("create_appointment") if isinstance(parsed.get("create_appointment"), dict) else None,
                                "create_lead": parsed.get("create_lead") if isinstance(parsed.get("create_lead"), dict) else None,
                            }
                        return {
                            "reply": response.text.strip(),
                            "transcript": "",
                            "handoff_to_human": False,
                            "create_order": None,
                            "create_appointment": None,
                            "create_lead": None,
                        }
                except Exception as err:
                    print(f"[Aviso] Modelo {model_name} falhou no WhatsApp: {err}. Tentando o próximo...")
                    continue

            return {
                "reply": "Nosso atendente virtual está com alta demanda agora. Aguarde um instante que já te respondemos!",
                "transcript": "",
                "handoff_to_human": False,
                "create_order": None,
            }

        # Modo demonstração / testes sem GEMINI_API_KEY
        if "FECHADA NO MOMENTO" in (company_rules or ""):
            return {
                "reply": f"Olá! No momento a {company_name} está fechada para pedidos. Voltamos no nosso horário de funcionamento!",
                "transcript": "",
                "handoff_to_human": False,
                "create_order": None,
            }

        msg_lower = (user_message or "").lower()
        if any(word in msg_lower for word in ("atendente", "humano", "gerente", "reclamação", "reclamacao", "dono")):
            return {
                "reply": f"Entendido! Vou chamar um atendente humano da {company_name} agora mesmo e pausar o atendimento automático.",
                "transcript": "",
                "handoff_to_human": True,
                "create_order": None,
            }

        if btype_norm == "platform":
            return {
                "reply": (
                    "Olá! Eu sou a Ayla, consultora virtual da CiberCosmos IA. "
                    "Nosso plano completo custa R$ 100,00 fixos/mês com 0% de comissão e 15 dias grátis para testar! "
                    "Veja as lojas modelo ao vivo em https://omnisite-ai.onrender.com/lojas ou me diga o nome do seu negócio!"
                ),
                "transcript": "",
                "handoff_to_human": False,
                "create_order": None,
                "create_appointment": None,
                "create_lead": None,
            }

        if audio_bytes and not user_message:
            return {
                "reply": (
                    f"[Modo Demonstração] Recebi seu áudio ({len(audio_bytes)} bytes) na {company_name}! "
                    "Com a GEMINI_API_KEY configurada no .env, eu ouço e anoto seu pedido automaticamente."
                ),
                "transcript": "[Áudio recebido em modo demonstração]",
                "handoff_to_human": False,
                "create_order": None,
                "create_appointment": None,
            }

        if image_bytes:
            if btype_norm == "workshop":
                return {
                    "reply": (
                        f"Recebi a foto do seu veículo/painel ({len(image_bytes)} bytes) na {company_name}! 🔧 "
                        "Nossa equipe técnica já deixou a imagem anexada para avaliação. "
                        "Qual é o modelo/ano do veículo e qual dia e horário ficam melhores para agendar?"
                    ),
                    "transcript": "",
                    "handoff_to_human": False,
                    "create_order": None,
                    "create_appointment": None,
                }
            return {
                "reply": (
                    f"Recebi a foto do seu pedido/guia ({len(image_bytes)} bytes) na {company_name}! 📄 "
                    "Nossa equipe e IA identificam os exames solicitados e confirmam pela guia original. "
                    "Qual dia e horário ficam melhores para você agendar?"
                ),
                "transcript": "",
                "handoff_to_human": False,
                "create_order": None,
                "create_appointment": None,
            }

        if any(phrase in msg_lower for phrase in ("confirmar pedido", "pode fechar", "fechar pedido", "quero pedir")):
            return {
                "reply": (
                    f"✅ Pedido anotado na {company_name}! Já enviei para a cozinha e aviso por aqui assim que entrar em preparo."
                ),
                "transcript": "",
                "handoff_to_human": False,
                "create_order": {
                    "customer_name": customer_name or "Cliente WhatsApp",
                    "delivery_type": "Entrega",
                    "address": "Endereço informado no WhatsApp",
                    "payment_method": "Pix",
                    "items_text": f"• {user_message}",
                    "total_display": "A confirmar",
                },
            }

        return {
            "reply": (
                f"[Modo Demonstração WhatsApp] Olá! Sou o atendente da {company_name}. "
                f"Recebi: \"{user_message}\". Para testar a criação automática de pedido no modo demo, "
                "digite 'quero pedir 1 combo' ou configure sua GEMINI_API_KEY no .env!"
            ),
            "transcript": "",
            "handoff_to_human": False,
            "create_order": None,
        }

    async def parse_menu_from_image(
        self,
        image_bytes: bytes,
        mime_type: str = "image/jpeg",
        default_category: str = "",
    ) -> list[dict[str, Any]]:
        """Lê uma foto de cardápio usando visão multimodal do Gemini e retorna itens estruturados."""
        if not self.client:
            return [
                {
                    "title": "Batata Frita Especial (Demo)",
                    "category": default_category or "Porções",
                    "description": "Porção crocante servida com molho da casa",
                    "price": "",
                    "options": [
                        {"name": "Meia", "price": "R$ 20,00", "description": ""},
                        {"name": "Inteira", "price": "R$ 35,00", "description": ""},
                    ],
                    "image_url": "",
                    "is_available": True,
                },
                {
                    "title": "Coca-Cola Lata 350ml (Demo)",
                    "category": default_category or "Refrigerantes",
                    "description": "Gelada",
                    "price": "R$ 7,00",
                    "options": [],
                    "image_url": "",
                    "is_available": True,
                },
            ]

        from google.genai import types

        category_hint = (
            f"Se a imagem não mostrar um nome de seção claro, use a categoria padrão: '{default_category}'."
            if default_category
            else "Use o título de seção visível na foto como categoria (ex: Porções, Caldos, Guarnições, Sucos, Refrigerantes, Bebidas, Espetos, Lanches)."
        )

        prompt = f"""
Você é um especialista em digitalização de cardápios brasileiros.
Analise atentamente a imagem deste cardápio e extraia TODOS os itens visíveis.

REGRAS OBRIGATÓRIAS:
1. {category_hint}
2. Formate todos os preços no padrão brasileiro: "R$ 25,00".
3. Se um item tiver MAIS DE UM tamanho, versão ou preço na mesma linha/tabela (ex: Simples / Completo, Meia / Inteira, P / M / G, 300ml / 500ml, Copo / Jarra), deixe "price": "" e coloque cada variação dentro de "options": [{{"name": "Simples", "price": "R$ 20,00", "description": ""}}, ...].
4. Se o item tiver apenas UM preço único, preencha "price": "R$ XX,XX" e deixe "options": [].
5. Extraia ingredientes ou detalhes curtos em "description" (vazio "" se não houver).
6. Não invente itens que não estejam na foto. Corrija erros óbvios de leitura/acentuação em português.

RESPONDA EXCLUSIVAMENTE EM JSON VÁLIDO neste formato:
{{
  "items": [
    {{
      "title": "Nome do item",
      "category": "Categoria",
      "description": "Descrição ou ingredientes",
      "price": "R$ 00,00",
      "options": [
        {{"name": "Meia", "price": "R$ 20,00", "description": ""}}
      ]
    }}
  ]
}}
""".strip()

        contents = [
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type or "image/jpeg"),
        ]

        for model_name in self.models_to_try:
            try:
                response = await self.client.aio.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=types.GenerateContentConfig(response_mime_type="application/json"),
                )
                if response and response.text:
                    parsed = _extract_json_object(response.text)
                    raw_items = (parsed or {}).get("items")
                    if isinstance(raw_items, list):
                        normalized = []
                        for item in raw_items:
                            if not isinstance(item, dict):
                                continue
                            title = str(item.get("title") or "").strip()
                            if not title:
                                continue
                            raw_opts = item.get("options") or []
                            clean_opts = []
                            if isinstance(raw_opts, list):
                                for opt in raw_opts:
                                    if isinstance(opt, dict) and str(opt.get("name") or "").strip():
                                        clean_opts.append(
                                            {
                                                "name": str(opt.get("name")).strip(),
                                                "price": str(opt.get("price") or "").strip(),
                                                "description": str(opt.get("description") or "").strip(),
                                            }
                                        )
                            normalized.append(
                                {
                                    "title": title,
                                    "category": str(item.get("category") or default_category or "").strip(),
                                    "description": str(item.get("description") or "").strip(),
                                    "price": "" if clean_opts else str(item.get("price") or "").strip(),
                                    "options": clean_opts,
                                    "image_url": "",
                                    "is_available": True,
                                }
                            )
                        return normalized
            except Exception as err:
                print(f"[Aviso] Modelo {model_name} falhou ao ler foto do cardápio: {err}")
                continue

        return []

    async def parse_exam_request_image(
        self,
        image_bytes: bytes,
        mime_type: str = "image/jpeg",
        company_name: str = "Clínica",
        available_services: list[str] | None = None,
        business_type: str = "clinic",
    ) -> dict[str, Any]:
        """
        Lê uma foto de pedido médico / guia de exame (clínica) OU foto do painel/problema do veículo (oficina)
        usando Gemini Vision e retorna itens identificados, alerta de preparo/segurança e serviço sugerido.
        """
        is_workshop = (business_type or "clinic").strip().lower() == "workshop"
        services_list = [s for s in (available_services or []) if s]
        services_text = "\n".join(f"- {s}" for s in services_list) if services_list else "Nenhum serviço específico listado."

        if not self.client:
            if is_workshop:
                return {
                    "exams": ["Luz de Injeção Eletrônica (Painel)"],
                    "matched_service": services_list[0] if services_list else "Diagnóstico com Scanner Automotivo (OBD-II)",
                    "fasting_note": "Se a luz estiver piscando ou houver luz vermelha de óleo/temperatura, evite rodar com o carro até a avaliação!",
                    "summary": f"Identificamos o alerta na foto do veículo. A equipe da {company_name} conferirá a foto anexa e fará a avaliação técnica no horário agendado!",
                }
            return {
                "exams": ["Hemograma Completo", "Glicemia em Jejum"],
                "matched_service": services_list[0] if services_list else "Exames conforme pedido médico (guia anexa)",
                "fasting_note": "Exames como Glicemia costumam exigir jejum de 8h a 12h (água liberada). Confirme na recepção.",
                "summary": f"Identificamos no pedido: Hemograma Completo e Glicemia em Jejum. A recepção da {company_name} conferirá a guia original no atendimento!",
            }

        from google.genai import types

        if is_workshop:
            prompt = f"""
Você é um consultor técnico virtual da oficina mecânica / auto center '{company_name}'.
O cliente enviou uma FOTO de uma luz acesa no painel do carro, peça, vazamento, pneu ou orçamento anterior.

SERVIÇOS CADASTRADOS NA OFICINA:
{services_text}

INSTRUÇÕES IMPORTANTES:
1. Identifique com precisão o que aparece na imagem (ex.: Luz de Injeção Eletrônica, Luz do ABS, Luz da Bateria, Pressão de Óleo, Temperatura do Motor, Pastilha de Freio, Pneu gasto/furado, Vazamento).
2. Se estiver borrada ou não der para ter certeza, NÃO chute! Deixe "exams" vazio ou com uma descrição honesta e avise em "summary" que o mecânico avaliará pessoalmente.
3. Em "matched_service", escolha o serviço cadastrado mais adequado acima (ex: Diagnóstico com Scanner, Revisão de Freios, etc.) ou "Avaliação / Diagnóstico Técnico (foto anexa)".
4. Se identificar algum alerta CRÍTICO de segurança (luz VERMELHA de óleo, temperatura/superaquecimento ou freio), preencha "fasting_note" com um aviso claro para NÃO rodar com o veículo por segurança. Caso contrário, dê uma dica curta ou deixe "".

Responda EXCLUSIVAMENTE em JSON válido neste formato:
{{
  "exams": ["Item/alerta identificado 1"],
  "matched_service": "Nome do serviço da oficina ou 'Avaliação / Diagnóstico Técnico (foto anexa)'",
  "fasting_note": "",
  "summary": "Resumo curto e claro em 1-2 frases para o cliente."
}}
""".strip()
        else:
            prompt = f"""
Você é um assistente de recepção da clínica '{company_name}'.
O paciente enviou a FOTO de um pedido médico / guia de exames (pode ser guia do SUS ou particular, digitada ou escrita à mão por médico).

EXAMES / SERVIÇOS CADASTRADOS NA CLÍNICA:
{services_text}

INSTRUÇÕES IMPORTANTES:
1. Leia com muito cuidado os nomes dos exames solicitados na imagem (ex: Hemograma, Glicemia, Colesterol, TSH, Urina tipo 1, Eletrocardiograma, Ultrassonografia, Raio-X, Radiografia Panorâmica, Teste do Pezinho, etc.).
2. Se alguma parte estiver borrada ou ilegível, NÃO invente exame! Cite apenas os exames que você conseguiu identificar com segurança e avise em "summary" que a recepção conferirá a guia original.
3. NUNCA dê diagnóstico médico nem interprete resultados.
4. Se houver exame que corresponda a um item cadastrado na clínica acima, coloque o nome exato dele em "matched_service"; caso sejam vários exames ou exames de laboratório não listados individualmente, coloque "Exames conforme pedido médico (guia anexa)".
5. Se identificar exames que normalmente exigem jejum (ex: Glicemia, Colesterol, Triglicerídeos, Perfil Lipídico, Ultrassom Abdominal), preencha "fasting_note" com uma orientação curta e educativa (ex: "Atenção: exames como Glicemia/Colesterol costumam exigir jejum de 8h a 12h, podendo beber água. Confirme na recepção."). Caso contrário, deixe "".

Responda EXCLUSIVAMENTE em JSON válido neste formato:
{{
  "exams": ["Nome do exame 1", "Nome do exame 2"],
  "matched_service": "Nome do serviço da clínica ou 'Exames conforme pedido médico (guia anexa)'",
  "fasting_note": "",
  "summary": "Resumo curto e acolhedor para o paciente em 1-2 frases (sempre lembrando que a recepção confere a guia original)."
}}
""".strip()

        contents = [
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type or "image/jpeg"),
        ]

        for model_name in self.models_to_try:
            try:
                response = await self.client.aio.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=types.GenerateContentConfig(response_mime_type="application/json"),
                )
                if response and response.text:
                    parsed = _extract_json_object(response.text)
                    if isinstance(parsed, dict):
                        exams = [
                            str(x).strip()
                            for x in (parsed.get("exams") or [])
                            if str(x).strip()
                        ]
                        return {
                            "exams": exams,
                            "matched_service": str(
                                parsed.get("matched_service") or "Exames conforme pedido médico (guia anexa)"
                            ).strip(),
                            "fasting_note": str(parsed.get("fasting_note") or "").strip(),
                            "summary": str(
                                parsed.get("summary")
                                or "Foto da guia anexada! Nossa recepção conferirá a guia original no atendimento."
                            ).strip(),
                        }
            except Exception as err:
                print(f"[Aviso] Modelo {model_name} falhou ao ler pedido de exame: {err}")
                continue

        return {
            "exams": [],
            "matched_service": "Exames conforme pedido médico (guia anexa)",
            "fasting_note": "",
            "summary": "Recebemos a foto da sua guia! Não foi possível ler todos os nomes automaticamente, mas ela ficou anexada e nossa recepção conferirá na hora do atendimento.",
        }

    async def build_company_from_prompt(
        self,
        company_snapshot: dict,
        user_message: str,
        history: list | None = None,
    ) -> dict:
        """Copiloto Ayla Construtora: interpreta pedidos em linguagem natural no Admin e gera atualizações estruturadas seguras para a empresa."""
        msg = (user_message or "").strip()
        if not msg:
            return {"reply": "Me diga o que você quer montar ou alterar no seu site que eu já faço pra você!", "updates": {}}

        if not self.client:
            # Fallback determinístico para testes / ambiente sem chave Gemini
            low = msg.lower()
            updates: dict = {}
            add_services: list[dict] = []
            if "escuro" in low or "dark" in low:
                updates["theme_mode"] = "dark"
            elif "claro" in low or "light" in low:
                updates["theme_mode"] = "light"
            if any(k in low for k in ("fecha a loja", "fechar a loja", "fechar loja", "fecha loja", "fechar a clínica", "fechar a clinica", "fechar a oficina")):
                updates["is_open"] = False
            elif any(k in low for k in ("abre a loja", "abrir a loja", "abrir loja", "abre loja", "abrir a clínica", "abrir a clinica", "abrir a oficina", "reabre")):
                updates["is_open"] = True

            toggle_services: list[dict] = []
            def _clean_item_query(raw: str) -> str:
                q = raw.strip(" .,!?")
                q = re.sub(r"\s+(?:de novo|novamente|agora|hoje|por favor)$", "", q, flags=re.IGNORECASE).strip()
                return q

            m_off = re.search(
                r"(?:acabou|pausa(?:r)?|desativa(?:r)?|cancela(?:r)?|esgotou|tira(?:r)?)\s+(?:a|o|as|os|de)?\s*([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 \-]{1,35})",
                low,
            )
            if m_off and not any(w in m_off.group(1) for w in ("loja", "clinica", "clínica", "oficina", "imprimir", "impress", "som", "notific", "alerta", "whatsapp", "zap", "robo", "robô", "inteligencia", "inteligência")) and m_off.group(1).strip() != "ia":
                toggle_services.append({"query": _clean_item_query(m_off.group(1)), "is_available": False})
            m_on = re.search(
                r"(?:ativa(?:r)?|reativa(?:r)?|voltou|chegou|libera(?:r)?)\s+(?:a|o|as|os|de)?\s*([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 \-]{1,35})",
                low,
            )
            if m_on and not any(w in m_on.group(1) for w in ("loja", "clinica", "clínica", "oficina", "pix", "imprimir", "impress", "som", "notific", "alerta", "whatsapp", "zap", "robo", "robô", "inteligencia", "inteligência")) and m_on.group(1).strip() != "ia":
                toggle_services.append({"query": _clean_item_query(m_on.group(1)), "is_available": True})

            # Ligar / Desligar IA do WhatsApp da loja no modo offline
            if any(k in low for k in ("ia do zap", "ia do whatsapp", "whatsapp ia", "atendente do zap", "atendente do whatsapp", "robo do zap", "robô do zap", "ia no zap", "ia no whatsapp")):
                if any(v in low for v in ("desativa", "desliga", "pausa", "para", "off")):
                    updates["whatsapp_enabled"] = False
                elif any(v in low for v in ("ativa", "liga", "reativa", "volta", "on")):
                    updates["whatsapp_enabled"] = True

            # Configurar Escudo Anti-Trote de Pedidos pelo Site no modo offline
            if any(k in low for k in ("escudo", "anti-trote", "antitrote", "anti trote")):
                if any(v in low for v in ("desativa", "desliga", "tira", "off")):
                    updates["web_order_security_mode"] = "none"
                elif "pix" in low:
                    updates["web_order_security_mode"] = "prepaid_pix"
                elif "todos" in low or "todo pedido" in low:
                    updates["web_order_security_mode"] = "confirm_all_whatsapp"
                else:
                    updates["web_order_security_mode"] = "smart_shield"
            for word, color in [
                ("verde", "emerald"),
                ("esmeralda", "emerald"),
                ("vermelho", "rose"),
                ("rosa", "rose"),
                ("âmbar", "amber"),
                ("ambar", "amber"),
                ("laranja", "amber"),
                ("dourado", "amber"),
                ("roxo", "purple"),
                ("azul", "blue"),
            ]:
                if word in low:
                    updates["primary_color"] = color
                    break
            if "capa impacto" in low or "hero" in low:
                updates["layout_style"] = "hero_cover"
            elif "editorial" in low:
                updates["layout_style"] = "editorial"
            elif "rápido" in low or "rapido" in low or "compacto" in low:
                updates["layout_style"] = "compact_menu"
            elif "clássico" in low or "classico" in low:
                updates["layout_style"] = "classic"

            # Extrai atualização de preço pontual: "muda/altera o preço da X para R$ 85"
            update_prices: list[dict] = []
            m_price = re.search(
                r"(?:muda(?:r)?|altera(?:r)?|ajusta(?:r)?|coloca(?:r)?)\s+(?:o\s+)?pre[çc]o\s+(?:da|do|de|das|dos)?\s*([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 \-]{1,35}?)\s+(?:para|pra|em)\s+R\$\s*(\d+(?:[.,]\d{1,2})?)",
                msg,
                flags=re.IGNORECASE,
            )
            if m_price:
                p_num = m_price.group(2).replace(".", ",")
                if "," not in p_num:
                    p_num = f"{p_num},00"
                update_prices.append({"query": m_price.group(1).strip(), "new_price": f"R$ {p_num}"})

            # Extrai aumento em massa por categoria: "aumenta (todas as) bebidas em R$ 2"
            m_bulk = re.search(
                r"(aumenta(?:r)?|sobe|subir|reduz(?:ir)?|diminui(?:r)?|baixa(?:r)?)\s+(?:o\s+pre[çc]o\s+)?(?:de\s+|da\s+|do\s+|das\s+|dos\s+)?(?:tod[ao]s\s+(?:os|as)\s+)?([A-Za-zÀ-ÿ0-9 ]{2,25}?)\s+em\s+R\$\s*(\d+(?:[.,]\d{1,2})?)",
                low,
            )
            if m_bulk:
                verb = m_bulk.group(1)
                cat = m_bulk.group(2).strip()
                val = float(m_bulk.group(3).replace(",", "."))
                if any(v in verb for v in ("reduz", "diminui", "baixa")):
                    val = -val
                update_prices.append({"category": cat, "delta": val})

            # Extrai pares simples "Nome R$ 35,00" ou "Nome por R$ 35" (somente se não for comando de troca de preço)
            if not update_prices:
                for m in re.finditer(r"([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 \-/]{2,40}?)\s+(?:por\s+)?R\$\s*(\d+(?:[.,]\d{1,2})?)", msg):
                    title = m.group(1).strip(" ,.-:;")
                    title = re.sub(r"^(?:adiciona(?:r)?|coloca(?:r)?|cria(?:r)?|inclui(?:r)?|e|com)\s+", "", title, flags=re.IGNORECASE).strip()
                    price_num = m.group(2).replace(".", ",")
                    if "," not in price_num:
                        price_num = f"{price_num},00"
                    if title:
                        add_services.append({
                            "title": title,
                            "category": "Destaques",
                            "price": f"R$ {price_num}",
                            "description": "",
                        })

            marketing_copy = ""
            ui_actions: dict = {}
            reply_text = "Prontinho! Já apliquei suas alterações e deixei tudo salvo para você testar no seu site!"

            # Comandos de controle direto dos botões do Painel Admin (Auto-Imprimir, Som, Abas, Tema do Painel)
            if any(k in low for k in ("auto-imprimir", "auto imprimir", "autoimprimir", "impressao automatica", "impressão automática", "impressao", "impressão")):
                if re.search(r"(?:desliga|desativa|para|pausa|desabilita|off)\w*[^.,;]{0,28}(?:auto[- ]?imprimir|autoimprimir|impress)", low):
                    ui_actions["auto_print"] = False
                    reply_text = "Prontinho! Desliguei o botão de Auto-Imprimir das suas comandas no painel."
                else:
                    ui_actions["auto_print"] = True
                    reply_text = "Prontinho! Liguei o botão de Auto-Imprimir no seu painel de Pedidos ao Vivo. Assim que entrar pedido novo, a comanda já imprime automático!"

            if any(k in low for k in ("som de pedido", "alerta sonoro", "notificaç", "notificac", "som dos pedidos", "aviso sonoro", "som do painel")):
                if re.search(r"(?:desliga|desativa|muta|silencia|tira)\w*[^.,;]{0,28}(?:som|alerta|aviso|notific)", low):
                    ui_actions["sound_alerts"] = False
                    reply_text = "Prontinho! Desativei o som e as notificações de pedidos no painel."
                else:
                    ui_actions["sound_alerts"] = True
                    reply_text = "Prontinho! Ativei o som e as notificações de novos pedidos no seu painel!"

            if any(k in low for k in ("abre pedidos", "abrir pedidos", "aba de pedidos", "aba pedidos", "ver pedidos", "meus pedidos")):
                ui_actions["open_tab"] = "orders"
                if not updates and "auto_print" not in ui_actions and "sound_alerts" not in ui_actions:
                    reply_text = "Abri a aba de Pedidos ao Vivo pra você!"
            elif any(k in low for k in ("abre agenda", "abrir agenda", "minha agenda", "aba agenda")):
                ui_actions["open_tab"] = "appointments"
                if not updates:
                    reply_text = "Abri a sua Agenda pra você!"
            elif any(k in low for k in ("abre whatsapp", "abrir whatsapp", "aba whatsapp", "abre o zap", "abrir o zap")):
                ui_actions["open_tab"] = "whatsapp"
                if not updates:
                    reply_text = "Abri a aba do WhatsApp IA pra você!"
            elif any(k in low for k in ("abre clientes", "abrir clientes", "aba clientes", "abre crm", "abrir crm", "abre pacientes")):
                ui_actions["open_tab"] = "customers"
                if not updates:
                    reply_text = "Abri a lista de Clientes (CRM) pra você!"
            elif any(k in low for k in ("abre relatorios", "abrir relatorios", "abre relatórios", "abrir relatórios", "aba relatorios", "aba relatórios")):
                ui_actions["open_tab"] = "reports"
                if not updates:
                    reply_text = "Abri a aba de Relatórios pra você!"
            elif any(k in low for k in ("minha empresa", "abre configuracoes", "abre configurações", "editar site")):
                ui_actions["open_tab"] = "companies"
                if not updates:
                    reply_text = "Abri a aba Minha Empresa pra você!"

            if "painel escuro" in low or ("escuro" in low and "painel" in low):
                ui_actions["admin_theme"] = "dark"
                updates.pop("theme_mode", None)
                reply_text = "Prontinho! Coloquei o seu painel administrativo no Modo Escuro!"
            elif "painel claro" in low or ("claro" in low and "painel" in low):
                ui_actions["admin_theme"] = "light"
                updates.pop("theme_mode", None)
                reply_text = "Prontinho! Coloquei o seu painel administrativo no Modo Claro!"

            # Consulta de CRM / Clientes / Telefone específico no modo offline
            analytics = company_snapshot.get("live_analytics") or {}
            crm_sum = analytics.get("crm_summary") or {}
            crm_list = analytics.get("crm_customers") or []
            if any(k in low for k in ("numero", "número", "telefone", "contato", "zap da", "zap do", "whatsapp da", "whatsapp do")):
                if analytics.get("private_note"):
                    reply_text = analytics["private_note"]
                else:
                    found_c = None
                    for c in crm_list:
                        cn = re.sub(r"[^a-z0-9]", "", (c.get("name") or "").lower())
                        if cn and len(cn) >= 3 and cn in re.sub(r"[^a-z0-9]", "", low):
                            found_c = c
                            break
                    if not found_c:
                        for c in crm_list:
                            first_w = ((c.get("name") or "").lower().split() or [""])[0]
                            if len(first_w) >= 3 and first_w in low:
                                found_c = c
                                break
                    if found_c:
                        reply_text = f"O contato de {found_c['name']} é {found_c.get('phone') or 'sem telefone salvo'} ({found_c.get('orders_count', 0)} pedido(s), total gasto R$ {found_c.get('total_spent', 0):.2f})."
                    else:
                        reply_text = f"Não encontrei esse nome exato na sua base de {crm_sum.get('total_customers_and_contacts', 0)} cliente(s)/contato(s) do CRM."
            elif any(k in low for k in ("quantos clientes", "total de clientes", "base de clientes", "meus clientes", "clientes no total")):
                if analytics.get("private_note"):
                    reply_text = analytics["private_note"]
                else:
                    tot_c = crm_sum.get("total_customers_and_contacts", 0)
                    buy_c = crm_sum.get("customers_who_ordered_or_booked", 0)
                    lead_c = crm_sum.get("whatsapp_contacts_without_order", 0)
                    vip_c = crm_sum.get("vip_recurring_customers", 0)
                    reply_text = f"Você tem {tot_c} cliente(s)/contato(s) no total no seu CRM: {buy_c} já fizeram pedido/agendamento ({vip_c} VIP) e {lead_c} chamaram no WhatsApp mas ainda não fecharam pedido!"
            # Consulta de vendas / agenda ao vivo no modo offline
            elif any(k in low for k in ("quanto vendi", "quanto eu vendi", "vendi", "vendas", "faturamento", "resumo", "agenda hoje", "agendamentos", "mais vendido")):
                if analytics.get("private_note"):
                    reply_text = analytics["private_note"]
                else:
                    t_ord = analytics.get("today_orders", 0)
                    t_rev = analytics.get("today_revenue", 0.0)
                    w_ord = analytics.get("week_orders", 0)
                    w_rev = analytics.get("week_revenue", 0.0)
                    t_appt = analytics.get("today_appointments_count", 0)
                    top_list = analytics.get("top_items") or []
                    top_str = f" O item mais pedido é {top_list[0]['name']} ({top_list[0]['qty']}x)." if top_list else ""
                    if company_snapshot.get("business_type") in ("clinic", "workshop", "salon"):
                        reply_text = f"Hoje você tem {t_appt} agendamento(s) confirmado(s)/ativo(s) e {analytics.get('month_appointments_count', 0)} nos últimos 30 dias!"
                    else:
                        rev_t = f"R$ {t_rev:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
                        rev_w = f"R$ {w_rev:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
                        reply_text = f"Hoje você registrou {t_ord} pedido(s) ({rev_t}) e {w_ord} pedido(s) nos últimos 7 dias ({rev_w}).{top_str}"
            elif any(k in low for k in ("post", "instagram", "status", "divulga", "legenda", "texto de promoção", "texto de promocao")):
                co_name = company_snapshot.get("name") or "nossa empresa"
                store_url = company_snapshot.get("store_url") or ""
                first_srvs = (company_snapshot.get("existing_services") or [])[:3]
                items_lines = "\n".join(
                    f"✨ {s['title']}" + (f" — {s['price']}" if s.get("price") else "")
                    for s in first_srvs
                    if isinstance(s, dict) and s.get("title")
                )
                marketing_copy = (
                    f"🔥 Novidades especiais na {co_name}!\n\n"
                    f"{items_lines}\n\n"
                    f"📲 Peça ou agende agora sem fila pelo nosso site oficial:\n{store_url}"
                ).strip()
                reply_text = "Preparei um texto prontinho pro seu Instagram e Status do WhatsApp! É só clicar em 'Copiar texto pronto' abaixo!"

            return {
                "reply": reply_text,
                "updates": updates,
                "add_services": add_services,
                "toggle_services": toggle_services,
                "update_prices": update_prices,
                "replace_services": False,
                "add_promotions": [],
                "add_coupons": [],
                "add_team_members": [],
                "marketing_copy": marketing_copy,
                "ui_actions": ui_actions,
            }

        from google.genai import types

        history_text = _format_history(history, limit=8)
        snapshot_json = json.dumps(company_snapshot, ensure_ascii=False)

        prompt = f"""
Você é a **Ayla Construtora**, assistente especialista da plataforma CiberCosmos IA dentro do Painel Administrativo.
Sua missão é ajudar o dono da empresa a MONTAR, PERSONALIZAR ou ATUALIZAR o site dele automaticamente a partir de pedidos simples em português (por texto ou voz).

ESTADO ATUAL DA EMPRESA (JSON):
{snapshot_json}
{history_text}

PEDIDO DO DONO AGORA:
{msg}

REGRAS IMPORTANTES:
1. Interprete com inteligência tudo o que o dono pediu e devolva APENAS os campos que ele mencionou ou pediu para criar/melhorar em "updates" e nas listas "add_*".
2. Se o dono pedir algo genérico como "construa um site para minha pizzaria/clínica/oficina" e der o nome ou ramo, você PODE criar uma tagline profissional, avisos, contexto da IA e exemplos iniciais coerentes de serviços/itens (avisando na resposta que ele pode ajustar preços depois!). Se ele não disse nem o ramo nem o nome ainda, faça 1 pergunta curtinha e amigável pedindo nome, ramo e principais itens/serviços.
3. Valores permitidos para campos visuais em "updates":
   - "primary_color": "blue" | "emerald" | "amber" | "rose" | "purple" | "slate" (ou hex #RRGGBB se pedir cor específica)
   - "theme_mode": "light" | "dark"
   - "layout_style": "classic" | "hero_cover" | "editorial" | "compact_menu"
   - "font_family": "sans" | "serif" | "mono"
   - "delivery_fee_mode": "none" | "fixed" | "neighborhood"
4. Outros campos permitidos em "updates":
   "name", "tagline", "section_title", "menu_note", "tv_ticker_text", "phone", "email", "address", "hours", "instagram_url", "pix_key", "delivery_fee_fixed", "delivery_time_default", "delivery_time_estimate" (ex: "" para desativado, "auto" para automático, ou "30-45 min", "45-60 min"), "insurance_plans", "booking_slot_minutes", "ai_prompt_context", "is_open" (true ou false — para abrir/fechar a loja na hora!), "closed_message" (aviso quando fechada, ex: "Fechamos hoje por causa da chuva, voltamos amanhã às 18h"), "require_prepaid_pix_web" (true ou false), "web_order_security_mode" ("none" | "prepaid_pix" | "confirm_all_whatsapp" | "smart_shield" — segurança anti-trote para pedidos feitos pelo site: sem trava, pix antecipado, confirmar todo pedido no WhatsApp, ou escudo inteligente IA que libera clientes antigos e confirma novos/suspeitos no Zap antes de imprimir!), "whatsapp_enabled" (true ou false — para ATIVAR ou DESATIVAR a IA no WhatsApp da loja na hora!), "whatsapp_audio_reply_mode" ("never" | "when_audio" | "always" — se a IA do WhatsApp responde só texto, áudio quando receber áudio ou sempre áudio), "whatsapp_pause_minutes" (inteiro em minutos da pausa para atendente humano), "whatsapp_call_auto_reply" (mensagem automática quando ligarem no WhatsApp).
   DICA: Se o dono pedir para ABRIR ou FECHAR a loja/clínica/oficina agora, defina "is_open": true ou false em "updates" (e preencha "closed_message" se ele deu um motivo)!
   DICA WHATSAPP: Se o dono pedir para ATIVAR ou DESATIVAR a IA do WhatsApp ("desativa a ia do zap", "liga a ia do whatsapp", "pausa o robô do zap"), SEMPRE defina "whatsapp_enabled": true ou false em "updates"!
   REGRA DE HONESTIDADE: NUNCA responda "Prontinho, já fiz!" para uma ação se você NÃO preencheu o campo correspondente em "updates", "ui_actions" ou nas listas. Se algo não for suportado, explique com sinceridade onde o dono faz no painel.
5. NUNCA inclua campos proibidos ("slug", "business_type", "ai_avatar_name", "ai_avatar_url", "ai_avatar_video_url", "subscription_status").
6. Por padrão, "replace_services" deve ser false (para ADICIONAR itens em "add_services" sem apagar o que o dono já cadastrou!). Só use "replace_services": true se o dono pedir explicitamente para "substituir todo o cardápio/serviços" ou "limpar tudo e recriar".
6b. PAUSAR / REATIVAR ITENS ESGOTADOS ("toggle_services"): Se o dono disser "acabou a picanha", "pausa/cancela/esgotou o item X", ou "chegou/ativa/reativa o item X", NÃO apague o item! Use "toggle_services": [{{"query": "picanha", "is_available": false}}] (ou true para reativar), usando o nome do item existente em "existing_services" (ou a palavra-chave dele)!
6c. ALTERAÇÃO DE PREÇOS PONTUAL OU EM MASSA ("update_prices"):
    - Para alterar 1 item específico: {{"query": "X-Bacon", "new_price": "R$ 35,00"}}
    - Para aumentar ou diminuir uma categoria (ou "all" para tudo) em reais: {{"category": "Bebidas", "delta": 2.0}} (use número negativo para desconto, ex: -2.0)
    - Para reajuste percentual: {{"category": "Bebidas", "percent": 10.0}}
6d. ANALISTA DE VENDAS, AGENDA E CRM PRIVADO DE CLIENTES: Se o dono perguntar sobre vendas, faturamento, item mais vendido, agendamentos, QUANTOS CLIENTES/CONTATOS tem no total (incluindo quem chamou no WhatsApp sem fazer pedido ainda!), clientes VIP, clientes sumidos ou pedir o TELEFONE/ENDEREÇO/HISTÓRICO de um cliente específico (ex: "me passa o número da Tais", "quanto o Leovando gastou?"), consulte "live_analytics" (incluindo "crm_summary" e a lista "crm_customers") e responda com os dados EXATOS! Se "live_analytics" tiver "private_note", respeite e avise que esses dados são privados do login do dono.
6e. CRIADORA DE POSTS (INSTAGRAM / STATUS DO WHATSAPP): Se o dono pedir texto/legenda de divulgação ou promoção para Instagram/WhatsApp Status, monte um texto criativo, curto e chamativo usando os itens, preços, promoções e link ("store_url") reais da empresa e coloque o texto pronto no campo "marketing_copy" (deixando "reply" curtinho avisando que o texto está pronto pra copiar!).
6f. CONTROLE AO VIVO DOS BOTÕES DO PAINEL ("ui_actions"): Você TEM poder para acionar botões do próprio painel do dono em tempo real! NUNCA diga que não consegue ligar o Auto-Imprimir ou o Som! Use "ui_actions" com apenas as chaves pedidas:
    - "auto_print": true ou false (se o dono pedir "liga/ativa a impressão", "liga o auto-imprimir", "desliga o auto-imprimir"!)
    - "sound_alerts": true ou false (se pedir "ativa/liga o som de pedidos", "ativa notificações", "desliga o som"!)
    - "open_tab": "companies" | "orders" | "appointments" | "whatsapp" | "customers" | "reports" (se pedir para abrir uma aba do painel, ex: "abre pedidos", "mostra o whatsapp", "abre clientes", "abre relatórios", "abre minha empresa")
    - "admin_theme": "dark" | "light" (se pedir para deixar o PAINEL administrativo escuro ou claro; diferente de "theme_mode" em updates que muda o site público!)
7. Escreva "reply" em português brasileiro simpático, bem curto e natural (1 a 3 frases — perfeito para ser falado em voz alta!).

Responda EXCLUSIVAMENTE em JSON válido neste formato:
{{
  "reply": "Resposta simpática da Ayla contando o que foi feito ou respondendo à dúvida.",
  "updates": {{}},
  "ui_actions": {{}},
  "add_services": [
    {{"title": "Nome do item/serviço", "category": "Categoria", "price": "R$ 35,00", "description": "Descrição curta"}}
  ],
  "toggle_services": [
    {{"query": "Nome ou palavra-chave do item", "is_available": false}}
  ],
  "update_prices": [
    {{"query": "Nome do item", "new_price": "R$ 35,00"}},
    {{"category": "Bebidas", "delta": 2.0}}
  ],
  "replace_services": false,
  "add_promotions": [
    {{"badge": "Combo da Semana", "title": "Nome da promoção", "description": "Detalhes", "original_price": "R$ 70,00", "price": "R$ 55,00"}}
  ],
  "add_coupons": [
    {{"code": "CUPOM10", "discount_type": "percent", "value": 10, "min_order": 0}}
  ],
  "add_team_members": [
    {{"name": "Nome do profissional", "specialty": "Especialidade", "registration": "CRM / Cargo", "schedule_note": "Seg a Sex 08h-18h", "bio": "Resumo curto"}}
  ],
  "marketing_copy": ""
}}
""".strip()

        for model_name in self.models_to_try:
            try:
                response = await self.client.aio.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(response_mime_type="application/json"),
                )
                if response and response.text:
                    parsed = _extract_json_object(response.text)
                    if isinstance(parsed, dict):
                        return {
                            "reply": str(parsed.get("reply") or "Alterações aplicadas com sucesso!").strip(),
                            "updates": parsed.get("updates") if isinstance(parsed.get("updates"), dict) else {},
                            "ui_actions": parsed.get("ui_actions") if isinstance(parsed.get("ui_actions"), dict) else {},
                            "add_services": parsed.get("add_services") if isinstance(parsed.get("add_services"), list) else [],
                            "toggle_services": parsed.get("toggle_services") if isinstance(parsed.get("toggle_services"), list) else [],
                            "update_prices": parsed.get("update_prices") if isinstance(parsed.get("update_prices"), list) else [],
                            "replace_services": bool(parsed.get("replace_services", False)),
                            "add_promotions": parsed.get("add_promotions") if isinstance(parsed.get("add_promotions"), list) else [],
                            "add_coupons": parsed.get("add_coupons") if isinstance(parsed.get("add_coupons"), list) else [],
                            "add_team_members": parsed.get("add_team_members") if isinstance(parsed.get("add_team_members"), list) else [],
                            "marketing_copy": str(parsed.get("marketing_copy") or "").strip(),
                        }
            except Exception as err:
                print(f"[Aviso] Modelo {model_name} falhou no Ayla Builder: {err}")
                continue

        return {
            "reply": "Tive uma instabilidade rapidinha ao processar seu pedido. Pode tentar enviar novamente em alguns segundos?",
            "updates": {},
            "ui_actions": {},
            "add_services": [],
            "toggle_services": [],
            "update_prices": [],
            "replace_services": False,
            "add_promotions": [],
            "add_coupons": [],
            "add_team_members": [],
            "marketing_copy": "",
        }


# Instância exportada para as rotas usarem
ai_service = AIService()
