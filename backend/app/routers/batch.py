import json
import zipfile
from io import BytesIO
from typing import List
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask

from app.config import get_settings
from app.services.image_compression import compress_image
from app.services.image_conversion import convert_image
from app.services.image_resizing import resize_image
from app.services.image_validation import validate_upload_file
from app.utils.file_handler import EphemeralStorage
from app.utils.rate_limiter import rate_limiter

router = APIRouter(prefix="/api", tags=["Batch ZIP"], dependencies=[Depends(rate_limiter.check)])


@router.post("/batch")
async def batch_process_endpoint(
    files: List[UploadFile] = File(...),
    operation: str = Form("compress"),  # compress | resize | convert
    quality: int = Form(80, ge=10, le=100),
    lossless: bool = Form(False),
    output_format: str = Form("AUTO"),
    width: int | None = Form(None, ge=1, le=10000),
    height: int | None = Form(None, ge=1, le=10000),
    percentage: float | None = Form(None, ge=1.0, le=500.0),
    maintain_aspect_ratio: bool = Form(True),
    preset: str | None = Form(None),
    algorithm: str = Form("lanczos"),
):
    settings = get_settings()
    if not files:
        raise HTTPException(status_code=400, detail="No files provided for batch processing.")
    if len(files) > settings.MAX_BATCH_FILES:
        for upload in files:
            await upload.close()
        raise HTTPException(
            status_code=400,
            detail=f"Batch limit exceeded: maximum {settings.MAX_BATCH_FILES} images per ZIP.",
        )

    zip_buffer = BytesIO()

    total_original = 0
    total_processed = 0
    used_names: dict[str, int] = {}

    try:
        with zipfile.ZipFile(zip_buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            for upload in files:
                validated = await validate_upload_file(upload)
                try:
                    op = operation.lower()
                    if op == "resize":
                        res = resize_image(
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
                        suffix = f"{res.width}x{res.height}"
                    elif op == "convert":
                        target = "WEBP" if output_format.upper() == "AUTO" else output_format
                        res = convert_image(
                            img=validated.image,
                            original_size=validated.original_size,
                            target_format=target,
                            quality=quality,
                            lossless=lossless,
                        )
                        suffix = ""
                    else:
                        res = compress_image(
                            img=validated.image,
                            original_format=validated.original_format,
                            original_size=validated.original_size,
                            quality=quality,
                            lossless=lossless,
                            output_format=output_format,
                        )
                        suffix = "opt"

                    base_name = EphemeralStorage.sanitize_download_name(
                        validated.original_filename, res.extension, suffix=suffix
                    )
                    if base_name in used_names:
                        used_names[base_name] += 1
                        stem, ext = base_name.rsplit(".", 1)
                        arcname = f"{stem}_{used_names[base_name]}.{ext}"
                    else:
                        used_names[base_name] = 1
                        arcname = base_name

                    zf.writestr(arcname, res.data)
                    total_original += res.original_size
                    total_processed += res.processed_size
                finally:
                    validated.image.close()

    except HTTPException:
        zip_buffer.close()
        raise
    except Exception as exc:
        zip_buffer.close()
        raise HTTPException(status_code=400, detail=f"Batch processing failed: {str(exc)}")
    finally:
        for upload in files:
            await upload.close()

    saved_pct = (
        round(((total_original - total_processed) / total_original) * 100, 2)
        if total_original > 0
        else 0.0
    )

    summary = json.dumps({
        "count": len(files),
        "original_size": total_original,
        "processed_size": total_processed,
        "saved_percent": saved_pct,
    })

    headers = {
        "Content-Disposition": 'attachment; filename="optipix_optimized_images.zip"',
        "X-Original-Size": str(total_original),
        "X-Processed-Size": str(total_processed),
        "X-Saved-Percent": str(saved_pct),
        "X-Batch-Summary": summary,
    }

    zip_buffer.seek(0)
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers=headers,
        background=BackgroundTask(zip_buffer.close),
    )
