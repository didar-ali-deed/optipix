from PIL import Image
from app.config import get_settings
from app.services.image_compression import ProcessedImageResult, encode_image

RESAMPLING_MAP = {
    "lanczos": Image.Resampling.LANCZOS,
    "bicubic": Image.Resampling.BICUBIC,
    "bilinear": Image.Resampling.BILINEAR,
    "nearest": Image.Resampling.NEAREST,
}

SOCIAL_PRESETS: dict[str, tuple[int, int]] = {
    "instagram_square": (1080, 1080),
    "instagram_portrait": (1080, 1350),
    "instagram_story": (1080, 1920),
    "youtube_thumbnail": (1280, 720),
    "twitter_post": (1600, 900),
    "twitter_header": (1500, 500),
    "linkedin_banner": (1584, 396),
    "linkedin_post": (1200, 627),
    "facebook_cover": (820, 312),
    "og_image": (1200, 630),
    "hd_720p": (1280, 720),
    "full_hd_1080p": (1920, 1080),
}


def resize_image(
    img: Image.Image,
    original_format: str,
    original_size: int,
    width: int | None = None,
    height: int | None = None,
    percentage: float | None = None,
    maintain_aspect_ratio: bool = True,
    preset: str | None = None,
    algorithm: str = "lanczos",
    quality: int = 88,
    output_format: str | None = None,
) -> ProcessedImageResult:
    settings = get_settings()
    orig_w, orig_h = img.size

    if preset and preset in SOCIAL_PRESETS:
        target_w, target_h = SOCIAL_PRESETS[preset]
    elif percentage is not None:
        scale = max(1.0, min(500.0, float(percentage))) / 100.0
        target_w = max(1, round(orig_w * scale))
        target_h = max(1, round(orig_h * scale))
    elif width and height:
        if maintain_aspect_ratio:
            ratio = min(width / orig_w, height / orig_h)
            target_w = max(1, round(orig_w * ratio))
            target_h = max(1, round(orig_h * ratio))
        else:
            target_w = width
            target_h = height
    elif width and not height:
        ratio = width / orig_w
        target_w = width
        target_h = max(1, round(orig_h * ratio)) if maintain_aspect_ratio else orig_h
    elif height and not width:
        ratio = height / orig_h
        target_h = height
        target_w = max(1, round(orig_w * ratio)) if maintain_aspect_ratio else orig_w
    else:
        target_w, target_h = orig_w, orig_h

    if target_w > settings.MAX_DIMENSION or target_h > settings.MAX_DIMENSION:
        raise ValueError(f"Target dimensions ({target_w}x{target_h}) exceed maximum {settings.MAX_DIMENSION}px.")

    resample_filter = RESAMPLING_MAP.get(algorithm.lower(), Image.Resampling.LANCZOS)
    resized_img = img.resize((target_w, target_h), resample=resample_filter)

    target_fmt = (output_format or original_format).upper()
    if target_fmt == "AUTO":
        target_fmt = original_format

    out_bytes, final_fmt, mime_type, ext = encode_image(
        img=resized_img,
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
        width=target_w,
        height=target_h,
        original_size=original_size,
        processed_size=processed_size,
        saved_percent=saved_pct,
    )
