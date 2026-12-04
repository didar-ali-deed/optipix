from io import BytesIO
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.utils.rate_limiter import rate_limiter


@pytest.fixture(autouse=True)
def reset_rate_limiter():
    rate_limiter._hits.clear()
    yield
    rate_limiter._hits.clear()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def sample_jpeg_bytes() -> bytes:
    img = Image.new("RGB", (600, 400), color=(249, 115, 22))
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=95)
    return buf.getvalue()


@pytest.fixture
def sample_png_rgba_bytes() -> bytes:
    img = Image.new("RGBA", (500, 500), color=(6, 182, 212, 128))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()
