import os
import uuid
from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, status
from app.models import User
from app.routers.auth import get_current_user

router = APIRouter(prefix="/upload", tags=["Upload de Mídia"])

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm"}

@router.post("/")
async def upload_media(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user)
):
    """Recebe uma foto ou vídeo do painel e devolve a URL pública para usar no site."""
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Formato não suportado. Use: {', '.join(ALLOWED_EXTENSIONS)}"
        )

    unique_name = f"{uuid.uuid4().hex}{ext}"
    file_path = os.path.join(UPLOAD_DIR, unique_name)

    content = await file.read()
    with open(file_path, "wb") as f:
        f.write(content)

    return {"url": f"http://127.0.0.1:8000/uploads/{unique_name}"}
