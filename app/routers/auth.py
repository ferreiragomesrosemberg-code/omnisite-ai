import hashlib
import hmac
import json
import os
import re
import secrets
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import quote

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from app.database import get_db
from app.models import User, Company, Lead, Service
from app.security import verify_password, get_password_hash, create_access_token, decode_access_token

load_dotenv()

router = APIRouter(prefix="/auth", tags=["Autenticação & Segurança"])

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    role: str
    email: str
    company_slug: Optional[str] = None

class UserResponse(BaseModel):
    id: int
    email: str
    role: str
    company_id: Optional[int] = None

@router.post("/login", response_model=TokenResponse)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db)
):
    """
    Endpoint de Login.
    Recebe 'username' (e-mail) e 'password' e retorna o Token JWT.
    """
    result = await db.execute(select(User).where(User.email == form_data.username))
    user = result.scalar_one_or_none()

    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha incorretos.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Usuário desativado. Entre em contato com o administrador.",
        )

    company_slug = None
    if user.company_id:
        c_res = await db.execute(select(Company).where(Company.id == user.company_id))
        comp = c_res.scalar_one_or_none()
        if comp:
            company_slug = comp.slug

    token_data = {
        "sub": user.email,
        "user_id": user.id,
        "role": user.role,
        "company_id": user.company_id,
        "company_slug": company_slug
    }
    access_token = create_access_token(token_data)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role,
        "email": user.email,
        "company_slug": company_slug
    }

async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db)
) -> User:
    """Verifica o token JWT em cada requisição protegida."""
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de acesso inválido ou expirado.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    email = payload.get("sub")
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário inválido ou inativo.")
    return user

async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Garante que apenas o Super Administrador (role == 'admin') acesse a rota."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso negado: apenas o administrador da plataforma tem permissão."
        )
    return current_user

@router.get("/me", response_model=UserResponse)
async def get_my_profile(current_user: User = Depends(get_current_user)):
    """Retorna os dados do usuário que está logado."""
    return current_user


# ==============================================================================
# PONTE HTTPS EM TEMPO REAL — AYLA DESKTOP <-> PAINEL SUPER ADMIN
# ==============================================================================
_DESKTOP_BRIDGE_TTL_SEC = 10.0
_DESKTOP_BRIDGE_CMD_TTL_SEC = 45.0
_DESKTOP_BRIDGE_STATE: dict[str, Any] = {
    "last_seen_at": 0.0,
    "role": "",
    "active_tab": "",
    "theme": "",
    "editing_slug": "",
    "company_name": "",
}
_DESKTOP_BRIDGE_COMMANDS: list[dict[str, Any]] = []
_DESKTOP_BRIDGE_NEXT_ID = 1


def _expected_desktop_bridge_key() -> str:
    raw = (os.getenv("AYLA_DESKTOP_BRIDGE_KEY") or os.getenv("GEMINI_API_KEY") or "").strip()
    if not raw:
        return ""
    return hashlib.sha256(f"cibercosmos-ayla-desktop-bridge-v1:{raw}".encode("utf-8")).hexdigest()


def _verify_desktop_bridge_key(x_ayla_bridge_key: Optional[str]) -> None:
    expected = _expected_desktop_bridge_key()
    provided = (x_ayla_bridge_key or "").strip()
    if not expected or not provided or not hmac.compare_digest(expected, provided):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chave da ponte Ayla Desktop inválida.",
        )


def _desktop_bridge_snapshot() -> dict[str, Any]:
    now = time.time()
    last_seen = float(_DESKTOP_BRIDGE_STATE.get("last_seen_at") or 0.0)
    connected = last_seen > 0.0 and (now - last_seen) < _DESKTOP_BRIDGE_TTL_SEC
    return {
        "ok": True,
        "connected": connected,
        "role": _DESKTOP_BRIDGE_STATE.get("role", "") if connected else "",
        "active_tab": _DESKTOP_BRIDGE_STATE.get("active_tab", "") if connected else "",
        "theme": _DESKTOP_BRIDGE_STATE.get("theme", "") if connected else "",
        "editing_slug": _DESKTOP_BRIDGE_STATE.get("editing_slug", "") if connected else "",
        "company_name": _DESKTOP_BRIDGE_STATE.get("company_name", "") if connected else "",
        "last_seen_ago_ms": int((now - last_seen) * 1000) if last_seen > 0 else None,
    }


def _prune_desktop_commands() -> None:
    now = time.time()
    _DESKTOP_BRIDGE_COMMANDS[:] = [
        c for c in _DESKTOP_BRIDGE_COMMANDS if (now - float(c.get("created_at", 0.0))) < _DESKTOP_BRIDGE_CMD_TTL_SEC
    ][-20:]


class DesktopBridgeCommandRequest(BaseModel):
    admin_theme: Optional[str] = None
    open_tab: Optional[str] = None
    edit_company: Optional[str] = None
    auto_print: Optional[bool] = None
    sound_alerts: Optional[bool] = None


@router.get("/desktop-bridge/poll")
async def desktop_bridge_poll(
    tab: str = Query(default=""),
    theme: str = Query(default=""),
    editing: str = Query(default=""),
    company: str = Query(default=""),
    current_user: User = Depends(require_admin),
):
    """Painel Super Admin envia heartbeat e recebe comandos ao vivo da Ayla Desktop."""
    _DESKTOP_BRIDGE_STATE["last_seen_at"] = time.time()
    _DESKTOP_BRIDGE_STATE["role"] = current_user.role
    _DESKTOP_BRIDGE_STATE["active_tab"] = (tab or "").strip()[:40]
    _DESKTOP_BRIDGE_STATE["theme"] = (theme or "").strip()[:20]
    _DESKTOP_BRIDGE_STATE["editing_slug"] = (editing or "").strip()[:80]
    _DESKTOP_BRIDGE_STATE["company_name"] = (company or "").strip()[:80]

    _prune_desktop_commands()
    commands = list(_DESKTOP_BRIDGE_COMMANDS)
    _DESKTOP_BRIDGE_COMMANDS.clear()
    return {"ok": True, "commands": commands}


@router.get("/desktop-bridge/status")
async def desktop_bridge_status(
    x_ayla_bridge_key: Optional[str] = Header(default=None, alias="X-Ayla-Bridge-Key"),
):
    """Ayla Desktop consulta se o Painel Super Admin está aberto ao vivo no navegador/app."""
    _verify_desktop_bridge_key(x_ayla_bridge_key)
    _prune_desktop_commands()
    snap = _desktop_bridge_snapshot()
    snap["pending_count"] = len(_DESKTOP_BRIDGE_COMMANDS)
    return snap


@router.post("/desktop-bridge/command")
async def desktop_bridge_command(
    payload: DesktopBridgeCommandRequest,
    x_ayla_bridge_key: Optional[str] = Header(default=None, alias="X-Ayla-Bridge-Key"),
):
    """Ayla Desktop envia um comando de UI para o Painel Super Admin aberto."""
    global _DESKTOP_BRIDGE_NEXT_ID
    _verify_desktop_bridge_key(x_ayla_bridge_key)
    _prune_desktop_commands()

    cmd: dict[str, Any] = {
        "id": _DESKTOP_BRIDGE_NEXT_ID,
        "created_at": time.time(),
    }
    _DESKTOP_BRIDGE_NEXT_ID += 1

    if payload.admin_theme in ("dark", "light"):
        cmd["admin_theme"] = payload.admin_theme
    if payload.open_tab:
        cmd["open_tab"] = payload.open_tab.strip()[:40]
    if payload.edit_company:
        cmd["edit_company"] = payload.edit_company.strip()[:80]
    if payload.auto_print is not None:
        cmd["auto_print"] = bool(payload.auto_print)
    if payload.sound_alerts is not None:
        cmd["sound_alerts"] = bool(payload.sound_alerts)

    _DESKTOP_BRIDGE_COMMANDS.append(cmd)
    snap = _desktop_bridge_snapshot()
    return {"ok": True, "queued": True, "command_id": cmd["id"], "connected": snap["connected"], "state": snap}


@router.get("/desktop-bridge/radar")
async def desktop_bridge_radar(
    x_ayla_bridge_key: Optional[str] = Header(default=None, alias="X-Ayla-Bridge-Key"),
    db: AsyncSession = Depends(get_db),
):
    """Radar Proativo da Ayla Desktop (Modo Sentinela): retorna resumo da plataforma sem expor dados financeiros privados dos lojistas."""
    _verify_desktop_bridge_key(x_ayla_bridge_key)

    leads_res = await db.execute(select(Lead).order_by(Lead.id.desc()))
    leads = leads_res.scalars().all()
    new_leads = [l for l in leads if (l.status or "novo") == "novo"]
    latest = leads[0] if leads else None

    comp_res = await db.execute(select(Company).order_by(Company.id.asc()))
    companies = comp_res.scalars().all()

    open_count = 0
    suspended_count = 0
    expiring_soon = []
    for c in companies:
        if c.effective_is_open and not c.is_subscription_blocked:
            open_count += 1
        if (c.subscription_status or "").lower() == "suspended" or c.is_subscription_blocked:
            suspended_count += 1
        days_left = c.subscription_days_left
        if days_left is not None and days_left <= 3:
            expiring_soon.append({
                "name": c.name,
                "slug": c.slug,
                "days_left": days_left,
                "status": c.subscription_status or "active",
            })

    def _serialize_lead(l: Lead) -> dict[str, Any]:
        return {
            "id": l.id,
            "name": l.name,
            "business_name": l.business_name,
            "whatsapp": l.whatsapp,
            "city": l.city or "",
            "segment": l.segment or "",
            "notes": l.notes or "",
            "status": l.status or "novo",
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }

    return {
        "ok": True,
        "leads_total": len(leads),
        "leads_new_count": len(new_leads),
        "latest_lead": _serialize_lead(latest) if latest else None,
        "recent_leads": [_serialize_lead(l) for l in leads[:10]],
        "companies_total": len(companies),
        "companies_open_count": open_count,
        "companies_suspended_count": suspended_count,
        "expiring_soon": expiring_soon,
    }


def _slugify_company(name: str) -> str:
    norm = "".join(
        ch for ch in unicodedata.normalize("NFD", (name or "minha-empresa").lower())
        if unicodedata.category(ch) != "Mn"
    )
    slug = re.sub(r"[^a-z0-9]+", "-", norm).strip("-")
    return slug[:48] or "nova-empresa"


def _infer_business_type(segment: str) -> str:
    s = "".join(
        ch for ch in unicodedata.normalize("NFD", (segment or "").lower())
        if unicodedata.category(ch) != "Mn"
    )
    if any(k in s for k in ("clinic", "consultor", "odont", "medic", "laborator")):
        return "clinic"
    if any(k in s for k in ("oficina", "mecanic", "auto center", "automot")):
        return "workshop"
    if any(k in s for k in ("barbear", "salao", "beleza", "estetic", "cabel", "manicur")):
        return "salon"
    if any(k in s for k in ("pet", "loja", "comercio", "servic")):
        return "retail"
    return "delivery"


def _parse_lead_briefing(notes: str) -> dict[str, str]:
    parsed: dict[str, str] = {}
    if not notes:
        return parsed
    patterns = {
        "primary_color": r"(?:^|\n|\|)\s*Cor\s*:\s*([a-zA-Z]+)",
        "theme_mode": r"(?:^|\n|\|)\s*Tema\s*:\s*([a-zA-Z]+)",
        "layout_style": r"(?:^|\n|\|)\s*Layout\s*:\s*([a-zA-Z_]+)",
        "photos_pref": r"(?:^|\n)\s*Fotos\s*:\s*([^\n]+)",
        "owner_email": r"(?:^|\n)\s*E-?mail\s*:\s*([^\s\n]+@[^\s\n]+)",
        "hours": r"(?:^|\n)\s*Hor[aá]rio\s*:\s*([^\n]+)",
        "address": r"(?:^|\n)\s*Endere[cç]o\s*:\s*([^\n]+)",
        "services_text": r"(?:^|\n)\s*(?:Servi[cç]os|Card[aá]pio)\s*:\s*([^\n]+)",
    }
    for key, pat in patterns.items():
        m = re.search(pat, notes, flags=re.IGNORECASE)
        if m:
            parsed[key] = m.group(1).strip()
    return parsed


def _starter_services_for_segment(segment: str, business_type: str, services_text: str = "") -> list[dict[str, str]]:
    items: list[dict[str, str]] = []
    if services_text and "foto do card" not in services_text.lower():
        raw_parts = [p.strip() for p in re.split(r"[,;\n]+", services_text) if p.strip()]
        for part in raw_parts[:10]:
            m_price = re.search(r"(R\$\s*\d+(?:[.,]\d{1,2})?)", part, flags=re.IGNORECASE)
            price = m_price.group(1).strip() if m_price else "Sob consulta"
            title = re.sub(r"[-–:]?\s*R\$\s*\d+(?:[.,]\d{1,2})?", "", part, flags=re.IGNORECASE).strip(" -–:")
            if title:
                items.append({
                    "title": title[:80],
                    "category": "Principais",
                    "description": "Item cadastrado a partir do seu briefing inicial — edite ou adicione fotos no painel!",
                    "price": price,
                })
    if items:
        return items

    seg_low = (segment or "").lower()
    if "sal" in seg_low or "barbear" in seg_low or "belez" in seg_low:
        return [
            {"title": "Corte & Finalização", "category": "Cabelo", "description": "Atendimento personalizado — ajuste o preço ou envie foto da sua tabela no painel.", "price": "R$ 45,00"},
            {"title": "Escova / Modelagem", "category": "Cabelo", "description": "Escova profissional com acabamento impecável.", "price": "R$ 60,00"},
            {"title": "Hidratação / Tratamento", "category": "Tratamentos", "description": "Brilho e maciez imediata para os fios.", "price": "R$ 80,00"},
        ]
    if business_type == "clinic":
        return [
            {"title": "Consulta de Avaliação", "category": "Consultas", "description": "Agendamento online e via WhatsApp IA 24h.", "price": "Sob consulta"},
            {"title": "Retorno / Acompanhamento", "category": "Consultas", "description": "Atendimento com hora marcada.", "price": "Sob consulta"},
        ]
    if business_type == "workshop":
        return [
            {"title": "Revisão Preventiva Completa", "category": "Revisão", "description": "Checklist completo com aviso no WhatsApp quando o carro ficar pronto.", "price": "Sob consulta"},
            {"title": "Troca de Óleo e Filtros", "category": "Manutenção", "description": "Serviço rápido com agendamento online.", "price": "Sob consulta"},
        ]
    return [
        {"title": "Combo Destaque da Casa", "category": "Destaques", "description": "Item inicial de demonstração — envie a foto do seu cardápio no painel para a IA preencher tudo automaticamente!", "price": "R$ 35,00"},
        {"title": "Opção Tradicional", "category": "Principais", "description": "Edite nome, preço e foto em segundos pelo seu painel.", "price": "R$ 25,00"},
    ]


class DesktopBridgeProvisionRequest(BaseModel):
    lead_id: Optional[int] = None
    business_name: Optional[str] = None
    owner_name: Optional[str] = None
    whatsapp: Optional[str] = None
    city: Optional[str] = None
    segment: Optional[str] = None
    slug: Optional[str] = None
    primary_color: Optional[str] = None
    theme_mode: Optional[str] = None
    layout_style: Optional[str] = None
    business_type: Optional[str] = None
    owner_email: Optional[str] = None
    owner_password: Optional[str] = None
    hours: Optional[str] = None
    address: Optional[str] = None
    services_text: Optional[str] = None
    mark_lead_status: str = "em_contato"


class DesktopBridgeLeadActionRequest(BaseModel):
    lead_id: int
    status: Optional[str] = None
    delete_lead: bool = False


@router.post("/desktop-bridge/provision-trial")
async def desktop_bridge_provision_trial(
    payload: DesktopBridgeProvisionRequest,
    x_ayla_bridge_key: Optional[str] = Header(default=None, alias="X-Ayla-Bridge-Key"),
    db: AsyncSession = Depends(get_db),
):
    """Ayla Desktop cria a loja completa de 15 dias grátis + usuário do dono + link WhatsApp a partir de um Lead."""
    _verify_desktop_bridge_key(x_ayla_bridge_key)

    lead = None
    if payload.lead_id is not None:
        res = await db.execute(select(Lead).where(Lead.id == payload.lead_id))
        lead = res.scalar_one_or_none()
        if not lead:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead não encontrado.")

    brief = _parse_lead_briefing(lead.notes if lead else "")
    business_name = (payload.business_name or (lead.business_name if lead else "") or "").strip()
    owner_name = (payload.owner_name or (lead.name if lead else "") or "Cliente").strip()
    whatsapp = (payload.whatsapp or (lead.whatsapp if lead else "") or "").strip()
    city = (payload.city or (lead.city if lead else "") or "").strip()
    segment = (payload.segment or (lead.segment if lead else "") or "Comércio Local").strip()

    if len(business_name) < 2:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Informe o lead_id ou business_name.")

    valid_colors = {"blue", "emerald", "amber", "rose", "purple", "slate"}
    color_raw = (payload.primary_color or brief.get("primary_color") or "").strip().lower()
    if color_raw not in valid_colors:
        color_raw = "rose" if any(k in segment.lower() for k in ("sal", "belez", "estet")) else "emerald"

    theme_raw = (payload.theme_mode or brief.get("theme_mode") or "light").strip().lower()
    theme_mode = "dark" if theme_raw in ("dark", "escuro") else "light"

    valid_layouts = {"classic", "hero_cover", "editorial", "compact_menu"}
    layout_raw = (payload.layout_style or brief.get("layout_style") or "hero_cover").strip().lower()
    layout_style = layout_raw if layout_raw in valid_layouts else "hero_cover"

    btype_raw = (payload.business_type or _infer_business_type(segment)).strip().lower()
    business_type = btype_raw if btype_raw in ("delivery", "retail", "clinic", "workshop", "salon") else "delivery"

    base_slug = _slugify_company(payload.slug or business_name)
    slug = base_slug
    suffix = 2
    while True:
        existing_co = await db.execute(select(Company).where(Company.slug == slug))
        if not existing_co.scalar_one_or_none():
            break
        slug = f"{base_slug}-{suffix}"
        suffix += 1

    owner_email = (payload.owner_email or brief.get("owner_email") or f"contato@{slug}.cibercosmos.app").strip().lower()
    existing_user = await db.execute(select(User).where(User.email == owner_email))
    if existing_user.scalar_one_or_none():
        owner_email = f"{slug}-{secrets.randbelow(900) + 100}@cibercosmos.app"

    raw_pwd = (payload.owner_password or "").strip()
    if len(raw_pwd) < 6:
        raw_pwd = f"Ciber@{secrets.randbelow(9000) + 1000}"

    hours = (payload.hours or brief.get("hours") or "Seg a Sáb • 08h às 19h").strip()[:120]
    address = (payload.address or brief.get("address") or city or "Atendimento local").strip()[:200]
    services_text = (payload.services_text or brief.get("services_text") or "").strip()

    now = datetime.now(timezone.utc)
    new_company = Company(
        slug=slug,
        name=business_name[:120],
        tagline=f"{business_name} — {segment}"[:180],
        business_type=business_type,
        primary_color=color_raw,
        font_family="sans",
        theme_mode=theme_mode,
        layout_style=layout_style,
        section_title="Nossos Serviços" if business_type in ("retail", "clinic", "workshop", "salon") else "Nosso Cardápio",
        menu_note="Preços e fotos iniciais do teste de 15 dias grátis — edite tudo em segundos pelo seu painel!",
        email=owner_email,
        phone=whatsapp[:40],
        address=address,
        hours=hours,
        order_channel="both",
        is_open=True,
        subscription_status="trial",
        subscription_expires_at=now + timedelta(days=15),
        ai_prompt_context=(
            f"Você é a atendente virtual oficial da {business_name} ({segment}) em {city or 'sua cidade'}. "
            f"Atenda com simpatia, apresente os serviços/produtos, tire dúvidas sobre horários ({hours}) e ajude o cliente."
        ),
    )

    for s in _starter_services_for_segment(segment, business_type, services_text):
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
        hashed_password=get_password_hash(raw_pwd),
        role="owner",
        company_id=new_company.id,
        is_active=True,
    )
    db.add(new_user)

    if lead is not None:
        st = (payload.mark_lead_status or "em_contato").strip().lower()
        if st in ("novo", "em_contato", "cliente", "descartado"):
            lead.status = st

    await db.commit()
    await db.refresh(new_company)

    public_base = (os.getenv("PUBLIC_BASE_URL") or "https://omnisite-ai.onrender.com").rstrip("/")
    site_url = f"{public_base}/loja/{quote(slug, safe='')}"
    admin_url = f"{public_base}/admin"

    digits = re.sub(r"\D", "", whatsapp)
    wa_phone = digits if digits.startswith("55") else (f"55{digits}" if len(digits) >= 8 else "")
    wa_message = (
        f"Olá {owner_name}! 🎉 Aqui é da CiberCosmos IA.\n"
        f"O site da *{business_name}* já está NO AR com seus *15 dias grátis*! 🚀\n\n"
        f"🌐 *Veja seu site:* {site_url}\n"
        f"🔐 *Seu Painel (com a Ayla te guiando passo a passo!):* {admin_url}\n"
        f"📧 Login: {owner_email}\n"
        f"🔑 Senha provisória: {raw_pwd}\n\n"
        f"Quando você entrar no painel, a Ayla já abre explicando cada campo! Você pode trocar fotos/banner, "
        f"enviar uma foto do seu cardápio/tabela pra IA cadastrar automaticamente ou me mandar aqui no WhatsApp o que quiser ajustar! 😊"
    )
    wa_url = f"https://web.whatsapp.com/send?phone={wa_phone}&text={quote(wa_message)}" if wa_phone else ""

    return {
        "ok": True,
        "lead_id": lead.id if lead else None,
        "company_id": new_company.id,
        "company_slug": slug,
        "company_name": new_company.name,
        "business_type": business_type,
        "primary_color": color_raw,
        "theme_mode": theme_mode,
        "layout_style": layout_style,
        "trial_days": 15,
        "owner_email": owner_email,
        "owner_password": raw_pwd,
        "site_url": site_url,
        "admin_url": admin_url,
        "whatsapp": whatsapp,
        "whatsapp_url": wa_url,
        "whatsapp_message": wa_message,
    }


@router.post("/desktop-bridge/update-lead")
async def desktop_bridge_update_lead(
    payload: DesktopBridgeLeadActionRequest,
    x_ayla_bridge_key: Optional[str] = Header(default=None, alias="X-Ayla-Bridge-Key"),
    db: AsyncSession = Depends(get_db),
):
    """Ayla Desktop atualiza status de um Lead (ou remove lead de teste quando solicitado pelo Rosemberg)."""
    _verify_desktop_bridge_key(x_ayla_bridge_key)
    res = await db.execute(select(Lead).where(Lead.id == payload.lead_id))
    lead = res.scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead não encontrado.")

    if payload.delete_lead:
        await db.delete(lead)
        await db.commit()
        return {"ok": True, "deleted": True, "lead_id": payload.lead_id}

    st = (payload.status or "").strip().lower()
    if st not in ("novo", "em_contato", "cliente", "descartado"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Status inválido.")
    lead.status = st
    await db.commit()
    return {"ok": True, "lead_id": lead.id, "status": lead.status}

