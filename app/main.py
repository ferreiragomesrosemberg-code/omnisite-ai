from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.init_db import init_db
from app.routers import companies, chat, auth, users

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Executado automaticamente ao iniciar o servidor
    print("Iniciando a API e verificando o banco de dados...")
    await init_db()
    yield
    # Executado ao desligar o servidor
    print("Encerrando a API...")

app = FastAPI(
    title="OmniSite AI - Plataforma Multi-tenant com Atendimento Inteligente",
    description="Backend assíncrono em Python com FastAPI, SQLAlchemy e Google Gemini.",
    version="1.0.0",
    lifespan=lifespan
)

# Configuração de CORS (Cross-Origin Resource Sharing)
# Permite que qualquer frontend (mesmo abrindo o arquivo index.html direto no navegador) faça requisições
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Conectando as rotas da nossa aplicação com o prefixo /api
app.include_router(companies.router, prefix="/api")
app.include_router(chat.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")

@app.get("/", tags=["Status"])
async def root():
    """Rota raiz para verificar se a API está no ar."""
    return {
        "status": "online",
        "message": "OmniSite AI API está rodando com sucesso!",
        "docs_url": "/docs"
    }