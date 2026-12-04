from PIL import Image
from app.services.image_compression import ProcessedImageResult, encode_image


def convert_image(
    img: Image.Image,
    original_size: int,
    target_format: str,
    quality: int = 85,
    lossless: bool = False,
) -> ProcessedImageResult:
    out_bytes, final_fmt, mime_type, ext = encode_image(
        img=img,
        target_format=target_format,
        quality=quality,
        lossless=lossless,
    )
    processed_size = len(out_bytes)
    saved_pct = round(((original_size - processed_size) / original_size) * 100, 2) if original_size > 0 else 0.0

    return ProcessedImageResult(
        data=out_bytes,
        format=final_fmt,
        mime_type=mime_type,
        extension=ext,
        width=img.width,
        height=img.height,
        original_size=original_size,
        processed_size=processed_size,
        saved_percent=saved_pct,
    )


def crop_image(
    img: Image.Image,
    original_format: str,
    original_size: int,
    x: int,
    y: int,
    width: int,
    height: int,
    quality: int = 90,
    output_format: str | None = None,
) -> ProcessedImageResult:
    img_w, img_h = img.size

    left = max(0, min(x, img_w - 1))
    top = max(0, min(y, img_h - 1))
    right = max(left + 1, min(left + width, img_w))
    bottom = max(top + 1, min(top + height, img_h))

    cropped = img.crop((left, top, right, bottom))

    target_fmt = (output_format or original_format).upper()
    if target_fmt == "AUTO":
        target_fmt = original_format

    out_bytes, final_fmt, mime_type, ext = encode_image(
        img=cropped,
        target_format=target_fmt,
        quality=quality,
        lossless=False,
    )

    processed_size = len(out_bytes)
    saved_pct = round(((original_size - processed_size) / original_size) * 100, 2) if original_size > 0 else 0.0

    return ProcessedImageResult(
        data=out_bytes,
        format=final_fmt,
        mime_type=mime_type,
        extension=ext,
        width=cropped.width,
        height=cropped.height,
        original_size=original_size,
        processed_size=processed_size,
        saved_percent=saved_pct,
    )
