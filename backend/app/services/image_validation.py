from io import BytesIO
from dataclasses import dataclass
from fastapi import HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError

try:
    import pillow_avif  # noqa: F401
    AVIF_SUPPORTED = True
except ImportError:
    AVIF_SUPPORTED = False

from app.config import get_settings

settings = get_settings()
Image.MAX_IMAGE_PIXELS = settings.MAX_IMAGE_PIXELS

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP", "AVIF"}
FORMAT_TO_MIME = {
    "JPEG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
    "AVIF": "image/avif",
}
FORMAT_TO_EXT = {
    "JPEG": "jpg",
    "PNG": "png",
    "WEBP": "webp",
    "AVIF": "avif",
}


@dataclass
class ValidatedImage:
    image: Image.Image
    original_format: str
    original_size: int
    original_filename: str
    width: int
    height: int


def inspect_magic_bytes(header: bytes) -> str | None:
    if len(header) < 12:
        return None
    if header.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "WEBP"
    if header[4:8] == b"ftyp" and header[8:12] in (b"avif", b"avis", b"mif1"):
        return "AVIF"
    return None


async def validate_upload_file(upload: UploadFile) -> ValidatedImage:
    try:
        raw_bytes = await upload.read()
    finally:
        await upload.close()
    size = len(raw_bytes)

    if size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File '{upload.filename or 'upload'}' is empty.",
        )

    if size > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.MAX_UPLOAD_MB} MB limit.",
        )

    detected_magic = inspect_magic_bytes(raw_bytes[:32])
    if detected_magic not in ALLOWED_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported or invalid image signature. Allowed formats: JPG, PNG, WebP, AVIF.",
        )

    if detected_magic == "AVIF" and not AVIF_SUPPORTED:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="AVIF decoding is not enabled in this server build.",
        )

    try:
        with Image.open(BytesIO(raw_bytes)) as img_check:
            img_check.verify()

        img = Image.open(BytesIO(raw_bytes))
        img.load()
        detected_format = (img.format or detected_magic).upper()
        if detected_format == "JPG":
            detected_format = "JPEG"

        if detected_format not in ALLOWED_FORMATS:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail=f"Unsupported decoded format: {detected_format}",
            )

        # Normalize EXIF rotation so dimensions and output match visual orientation
        img = ImageOps.exif_transpose(img)
        width, height = img.size

        if width > settings.MAX_DIMENSION or height > settings.MAX_DIMENSION:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Image dimensions ({width}x{height}) exceed max {settings.MAX_DIMENSION}px.",
            )

        if (width * height) > settings.MAX_IMAGE_PIXELS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Image pixel count exceeds safety limit.",
            )

        return ValidatedImage(
            image=img,
            original_format=detected_format,
            original_size=size,
            original_filename=upload.filename or "image",
            width=width,
            height=height,
        )

    except Image.DecompressionBombError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Decompression bomb protection triggered: image resolution is too large.",
        )
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Corrupted or unreadable image file: {str(exc)}",
        )
