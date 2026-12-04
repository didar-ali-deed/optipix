from io import BytesIO
from pathlib import Path
import zipfile
from app.config import get_settings
from app.utils.file_handler import EphemeralStorage


def test_rejects_invalid_file_upload(client):
    fake_script = b"#!/bin/bash\necho malicious payload"
    res = client.post(
        "/api/compress",
        files={"file": ("fake.jpg", fake_script, "image/jpeg")},
    )
    assert res.status_code == 415


def test_rejects_oversized_upload(client):
    settings = get_settings()
    oversized = b"\xff\xd8\xff\xe0" + (b"\x00" * (settings.max_upload_bytes + 1024))
    res = client.post(
        "/api/compress",
        files={"file": ("huge.jpg", oversized, "image/jpeg")},
    )
    assert res.status_code == 413


def test_batch_zip_generation_and_cleanup(client, sample_jpeg_bytes, sample_png_rgba_bytes):
    res = client.post(
        "/api/batch",
        files=[
            ("files", ("one.jpg", sample_jpeg_bytes, "image/jpeg")),
            ("files", ("two.png", sample_png_rgba_bytes, "image/png")),
        ],
        data={"operation": "convert", "output_format": "WEBP", "quality": "80"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/zip"

    with zipfile.ZipFile(BytesIO(res.content)) as zf:
        names = zf.namelist()
        assert len(names) == 2
        assert all(name.endswith(".webp") for name in names)


def test_ephemeral_storage_cleanup():
    temp_dir = EphemeralStorage.create_temp_dir(prefix="optipix_test_")
    temp_file = EphemeralStorage.safe_temp_file(temp_dir, "webp")
    temp_file.write_bytes(b"test")
    assert temp_file.exists()

    EphemeralStorage.cleanup_paths([temp_dir])
    assert not Path(temp_dir).exists()
