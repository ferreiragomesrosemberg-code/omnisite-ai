from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from typing import Optional

from app.database import get_db
from app.models import User, Company
from app.security import verify_password, create_access_token, decode_access_token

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