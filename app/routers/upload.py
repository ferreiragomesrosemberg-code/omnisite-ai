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

    if HAS_CLOUDINARY:
        try:
            result = await asyncio.to_thread(
                cloudinary.uploader.upload,
                content,
                folder="omnisite_ai",
                resource_type="auto",
            )
            return {"url": result["secure_url"]}
        except Exception as err:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Erro ao enviar mídia para o Cloudinary: {err}"
            )

    unique_name = f"{uuid.uuid4().hex}{ext}"
    file_path = os.path.join(UPLOAD_DIR, unique_name)
    with open(file_path, "wb") as f:
        f.write(content)

    return {"url": f"/uploads/{unique_name}"}
