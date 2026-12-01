import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.init_db import init_db
from app.routers import companies, chat, auth, users, upload

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Iniciando a API e verificando o banco de dados...")
    await init_db()
    yield
    print("Encerrando a API...")

app = FastAPI(
    title="OmniSite AI - Plataforma Multi-tenant com Atendimento Inteligente",
    description="Backend assíncrono em Python com FastAPI, SQLAlchemy e Google Gemini.",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(companies.router, prefix="/api")
app.include_router(chat.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(upload.router, prefix="/api")

os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

@app.get("/", tags=["Status"])
async def root():
    """Rota raiz para verificar se a API está no ar."""
    return {
        "status": "online",
        "message": "OmniSite AI API está rodando com sucesso!",
        "docs_url": "/docs"
    }
