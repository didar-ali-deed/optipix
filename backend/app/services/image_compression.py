from io import BytesIO
from dataclasses import dataclass
from PIL import Image
from app.services.image_validation import AVIF_SUPPORTED, FORMAT_TO_EXT, FORMAT_TO_MIME


@dataclass
class ProcessedImageResult:
    data: bytes
    format: str
    mime_type: str
    extension: str
    width: int
    height: int
    original_size: int
    processed_size: int
    saved_percent: float


def flatten_alpha_for_jpeg(img: Image.Image, bg_color: tuple[int, int, int] = (255, 255, 255)) -> Image.Image:
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        background = Image.new("RGB", rgba.size, bg_color)
        background.paste(rgba, mask=rgba.split()[3])
        return background
    if img.mode != "RGB":
        return img.convert("RGB")
    return img


def encode_image(
    img: Image.Image,
    target_format: str,
    quality: int = 80,
    lossless: bool = False,
) -> tuple[bytes, str, str, str]:
    fmt = target_format.upper()
    if fmt == "JPG":
        fmt = "JPEG"
    if fmt == "AVIF" and not AVIF_SUPPORTED:
        fmt = "WEBP"

    quality = max(10, min(100, int(quality)))
    buffer = BytesIO()

    if fmt == "JPEG":
        rgb_img = flatten_alpha_for_jpeg(img)
        effective_q = 95 if lossless else quality
        rgb_img.save(
            buffer,
            format="JPEG",
            quality=effective_q,
            optimize=True,
            progressive=True,
            subsampling=0 if effective_q >= 90 else 2,
        )

    elif fmt == "PNG":
        work_img = img
        if not lossless and quality < 95:
            # Quantize to 256 adaptive colors while preserving full RGBA alpha channel
            colors = max(32, min(256, int((quality / 100) * 256)))
            if work_img.mode not in ("RGBA", "RGB"):
                work_img = work_img.convert("RGBA")
            work_img = work_img.quantize(colors=colors, method=Image.Quantize.FASTOCTREE)
        work_img.save(buffer, format="PNG", optimize=True, compress_level=9)

    elif fmt == "WEBP":
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
        img.save(
            buffer,
            format="WEBP",
            quality=quality,
            lossless=lossless,
            method=6,
        )

    elif fmt == "AVIF":
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
        img.save(
            buffer,
            format="AVIF",
            quality=100 if lossless else quality,
            speed=6,
        )

    else:
        raise ValueError(f"Unsupported target format: {fmt}")

    raw_out = buffer.getvalue()
    return raw_out, fmt, FORMAT_TO_MIME[fmt], FORMAT_TO_EXT[fmt]


def compress_image(
    img: Image.Image,
    original_format: str,
    original_size: int,
    quality: int = 80,
    lossless: bool = False,
    output_format: str | None = None,
) -> ProcessedImageResult:
    target_fmt = (output_format or original_format).upper()
    if target_fmt == "AUTO":
        target_fmt = original_format

    out_bytes, final_fmt, mime_type, ext = encode_image(
        img=img,
        target_format=target_fmt,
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
