from io import BytesIO
from PIL import Image


def test_png_to_webp_conversion_preserves_alpha(client, sample_png_rgba_bytes):
    res = client.post(
        "/api/convert",
        files={"file": ("icon.png", sample_png_rgba_bytes, "image/png")},
        data={"target_format": "WEBP", "quality": "85"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "image/webp"

    out_img = Image.open(BytesIO(res.content))
    assert out_img.format == "WEBP"
    assert out_img.mode == "RGBA"


def test_png_to_jpeg_flattens_transparency_cleanly(client, sample_png_rgba_bytes):
    res = client.post(
        "/api/convert",
        files={"file": ("icon.png", sample_png_rgba_bytes, "image/png")},
        data={"target_format": "JPEG", "quality": "90"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "image/jpeg"

    out_img = Image.open(BytesIO(res.content))
    assert out_img.format == "JPEG"
    assert out_img.mode == "RGB"
