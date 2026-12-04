from io import BytesIO
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from app.services.image_conversion import crop_image
from app.services.image_validation import validate_upload_file
from app.utils.file_handler import EphemeralStorage
from app.utils.rate_limiter import rate_limiter

router = APIRouter(prefix="/api", tags=["Cropper"], dependencies=[Depends(rate_limiter.check)])


@router.post("/crop")
async def crop_endpoint(
    file: UploadFile = File(...),
    x: int = Form(..., ge=0),
    y: int = Form(..., ge=0),
    width: int = Form(..., ge=1),
    height: int = Form(..., ge=1),
    quality: int = Form(90, ge=10, le=100),
    output_format: str = Form("AUTO"),
):
    validated = await validate_upload_file(file)
    try:
        result = crop_image(
            img=validated.image,
            original_format=validated.original_format,
            original_size=validated.original_size,
            x=x,
            y=y,
            width=width,
            height=height,
            quality=quality,
            output_format=output_format,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        validated.image.close()

    download_name = EphemeralStorage.sanitize_download_name(
        validated.original_filename, result.extension, suffix="cropped"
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
