import os
import uuid
import asyncio
from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, status
from dotenv import load_dotenv
from app.models import User
from app.routers.auth import get_current_user

load_dotenv()

router = APIRouter(prefix="/upload", tags=["Upload de Mídia"])

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm"}

CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "")
CLOUD_KEY = os.getenv("CLOUDINARY_API_KEY", "")
CLOUD_SECRET = os.getenv("CLOUDINARY_API_SECRET", "")

HAS_CLOUDINARY = bool(CLOUD_NAME and CLOUD_KEY and CLOUD_SECRET)

if HAS_CLOUDINARY:
    import cloudinary
    import cloudinary.uploader

    cloudinary.config(
        cloud_name=CLOUD_NAME,
        api_key=CLOUD_KEY,
        api_secret=CLOUD_SECRET,
        secure=True,
    )

async def save_media_bytes(content: bytes, ext: str = ".jpg", folder: str = "omnisite_ai") -> str:
    """Salva bytes de mídia no Cloudinary (produção) ou na pasta local /uploads."""
    safe_ext = ext.lower() if ext and ext.startswith(".") else ".jpg"
    if HAS_CLOUDINARY:
        result = await asyncio.to_thread(
            cloudinary.uploader.upload,
            content,
            folder=folder,
            resource_type="auto",
        )
        return result["secure_url"]

    unique_name = f"{uuid.uuid4().hex}{safe_ext}"
    file_path = os.path.join(UPLOAD_DIR, unique_name)
    with open(file_path, "wb") as f:
        f.write(content)
    return f"/uploads/{unique_name}"


@router.post("/")
async def upload_media(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user)
):
    """Envia foto ou vídeo para o Cloudinary (produção) ou pasta local (desenvolvimento)."""
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Formato não suportado. Use: {', '.join(ALLOWED_EXTENSIONS)}"
        )

    content = await file.read()
    try:
        url = await save_media_bytes(content, ext=ext, folder="omnisite_ai")
        return {"url": url}
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Erro ao enviar mídia: {err}"
        )
