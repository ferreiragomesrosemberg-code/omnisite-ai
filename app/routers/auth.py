import hashlib
import hmac
import os
import time
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from app.database import get_db
from app.models import User, Company, Lead
from app.security import verify_password, create_access_token, decode_access_token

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

    return {
        "ok": True,
        "leads_total": len(leads),
        "leads_new_count": len(new_leads),
        "latest_lead": (
            {
                "id": latest.id,
                "name": latest.name,
                "business_name": latest.business_name,
                "whatsapp": latest.whatsapp,
                "city": latest.city or "",
                "segment": latest.segment or "",
                "status": latest.status or "novo",
                "created_at": latest.created_at.isoformat() if latest.created_at else None,
            }
            if latest
            else None
        ),
        "companies_total": len(companies),
        "companies_open_count": open_count,
        "companies_suspended_count": suspended_count,
        "expiring_soon": expiring_soon,
    }

