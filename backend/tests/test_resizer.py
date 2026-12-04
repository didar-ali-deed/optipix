from io import BytesIO
from PIL import Image


def test_resize_preserves_aspect_ratio(client, sample_jpeg_bytes):
    # Original is 600x400 (3:2 ratio). Requesting width=300 should yield 300x200.
    res = client.post(
        "/api/resize",
        files={"file": ("photo.jpg", sample_jpeg_bytes, "image/jpeg")},
        data={"width": "300", "maintain_aspect_ratio": "true"},
    )
    assert res.status_code == 200
    assert res.headers["X-Width"] == "300"
    assert res.headers["X-Height"] == "200"

    out_img = Image.open(BytesIO(res.content))
    assert out_img.size == (300, 200)


def test_resize_social_preset(client, sample_jpeg_bytes):
    res = client.post(
        "/api/resize",
        files={"file": ("thumb.jpg", sample_jpeg_bytes, "image/jpeg")},
        data={"preset": "youtube_thumbnail"},
    )
    assert res.status_code == 200
    assert res.headers["X-Width"] == "1280"
    assert res.headers["X-Height"] == "720"


def test_crop_endpoint(client, sample_jpeg_bytes):
    res = client.post(
        "/api/crop",
        files={"file": ("crop.jpg", sample_jpeg_bytes, "image/jpeg")},
        data={"x": "50", "y": "50", "width": "200", "height": "150"},
    )
    assert res.status_code == 200
    assert res.headers["X-Width"] == "200"
    assert res.headers["X-Height"] == "150"
