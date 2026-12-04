from io import BytesIO
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from app.services.image_resizing import SOCIAL_PRESETS, resize_image
from app.services.image_validation import validate_upload_file
from app.utils.file_handler import EphemeralStorage
from app.utils.rate_limiter import rate_limiter

router = APIRouter(prefix="/api", tags=["Resizer"], dependencies=[Depends(rate_limiter.check)])


@router.get("/presets")
def list_resize_presets():
    return {
        key: {"width": dims[0], "height": dims[1]}
        for key, dims in SOCIAL_PRESETS.items()
    }


@router.post("/resize")
async def resize_endpoint(
    file: UploadFile = File(...),
    width: int | None = Form(None, ge=1, le=10000),
    height: int | None = Form(None, ge=1, le=10000),
    percentage: float | None = Form(None, ge=1.0, le=500.0),
    maintain_aspect_ratio: bool = Form(True),
    preset: str | None = Form(None),
    algorithm: str = Form("lanczos"),
    quality: int = Form(88, ge=10, le=100),
    output_format: str = Form("AUTO"),
):
    validated = await validate_upload_file(file)
    try:
        result = resize_image(
            img=validated.image,
            original_format=validated.original_format,
            original_size=validated.original_size,
            width=width,
            height=height,
            percentage=percentage,
            maintain_aspect_ratio=maintain_aspect_ratio,
            preset=preset,
            algorithm=algorithm,
            quality=quality,
            output_format=output_format,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        validated.image.close()

    download_name = EphemeralStorage.sanitize_download_name(
        validated.original_filename, result.extension, suffix=f"{result.width}x{result.height}"
    )

    headers = {
        "Content-Disposition": f'attachment; filename="{download_name}"',
        "X-Original-Size": str(result.original_size),
        "X-Processed-Size": str(result.processed_size),
        "X-Saved-Percent": str(result.saved_percent),
        "X-Output-Format": result.format,
        "X-Width": str(result.width),
        "X-Height": str(result.height),
    }

    return StreamingResponse(BytesIO(result.data), media_type=result.mime_type, headers=headers)
