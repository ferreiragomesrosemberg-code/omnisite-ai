import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.init_db import init_db
from app.routers import companies, chat, auth, users, upload, orders, whatsapp, leads, appointments
from app.services.geo_service import reverse_geocode
from app.services.tts_service import synthesize_speech_mp3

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
app.include_router(orders.router, prefix="/api")
app.include_router(whatsapp.router, prefix="/api")
app.include_router(leads.router, prefix="/api")
app.include_router(appointments.router, prefix="/api")

os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


@app.api_route("/health", methods=["GET", "HEAD"], tags=["Status"])
async def health_check():
    """Endpoint leve de health check para Render e monitores de uptime."""
    return {"status": "ok"}


@app.get("/api/geo/reverse", tags=["Geolocalização"])
async def geo_reverse_lookup(
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
):
    """Converte coordenadas GPS do navegador/celular em rua, bairro e link do Google Maps."""
    return await reverse_geocode(lat, lng)


class TTSRequest(BaseModel):
    text: str
    voice: str = "pt-BR-FranciscaNeural"


@app.post("/api/tts", tags=["Atendimento com IA"])
async def text_to_speech(payload: TTSRequest):
    """Gera áudio MP3 natural em português para o botão 'Ouvir' no chat."""
    text = (payload.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Texto vazio.")
    try:
        audio_bytes = await synthesize_speech_mp3(text, voice=payload.voice)
    except Exception as err:
        raise HTTPException(status_code=503, detail=f"Serviço de voz indisponível: {err}")
    if not audio_bytes:
        raise HTTPException(status_code=503, detail="Não foi possível sintetizar o áudio.")
    return Response(content=audio_bytes, media_type="audio/mpeg")


# Em produção, serve o build compilado do React (frontend-react/dist) no mesmo servidor
DIST_DIR = os.path.join("frontend-react", "dist")
if os.path.isdir(DIST_DIR):
    assets_dir = os.path.join(DIST_DIR, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def serve_react_spa(full_path: str):
        """Entrega arquivos estáticos da raiz do build ou index.html para rotas SPA."""
        if full_path:
            candidate = os.path.abspath(os.path.join(DIST_DIR, full_path))
            dist_root = os.path.abspath(DIST_DIR)
            if candidate.startswith(dist_root + os.sep) and os.path.isfile(candidate):
                if full_path == "sw.js":
                    return FileResponse(
                        candidate,
                        media_type="application/javascript",
                        headers={"Cache-Control": "no-cache"},
                    )
                if full_path.endswith(".webmanifest"):
                    return FileResponse(
                        candidate,
                        media_type="application/manifest+json",
                        headers={"Cache-Control": "no-cache"},
                    )
                return FileResponse(candidate)
        return FileResponse(os.path.join(DIST_DIR, "index.html"))
else:
    @app.api_route("/", methods=["GET", "HEAD"], tags=["Status"])
    async def root():
        """Rota raiz para verificar se a API está no ar."""
        return {
            "status": "online",
            "message": "OmniSite AI API está rodando com sucesso!",
            "docs_url": "/docs"
        }
