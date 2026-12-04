from fastapi import APIRouter
from app.config import get_settings
from app.services.image_validation import AVIF_SUPPORTED

try:
    import cv2  # noqa: F401
    OPENCV_SUPPORTED = True
except ImportError:
    OPENCV_SUPPORTED = False

router = APIRouter(tags=["System"])


@router.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": settings.VERSION,
    }


@router.get("/api/capabilities")
def capabilities():
    settings = get_settings()
    formats = ["jpeg", "jpg", "png", "webp"]
    if AVIF_SUPPORTED:
        formats.append("avif")
    return {
        "supported_formats": formats,
        "avif_supported": AVIF_SUPPORTED,
        "opencv_supported": OPENCV_SUPPORTED,
        "limits": {
            "max_upload_mb": settings.MAX_UPLOAD_MB,
            "max_batch_files": settings.MAX_BATCH_FILES,
            "max_dimension_px": settings.MAX_DIMENSION,
            "max_megapixels": round(settings.MAX_IMAGE_PIXELS / 1_000_000, 1),
        },
        "privacy": {
            "retention": "zero",
            "storage": "ephemeral_memory_and_temp_auto_deleted",
        },
    }
