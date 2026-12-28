import os
from datetime import datetime, timedelta, timezone
from passlib.context import CryptContext
import jwt

# Chave secreta para assinar os tokens JWT (em produção fica no .env)
SECRET_KEY = os.getenv("SECRET_KEY", "omnisite_chave_secreta_super_segura_123456")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # Token válido por 7 dias

# Gerenciador de senhas com algoritmo Bcrypt
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifica se a senha digitada confere com o hash salvo no banco."""
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    """Gera o hash criptografado da senha pura."""
    return pwd_context.hash(password)

def create_access_token(data: dict) -> str:
    """Gera o crachá digital (Token JWT) assinado criptograficamente."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> dict:
    """Decodifica e valida o crachá JWT."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload
    except Exception:
        return None