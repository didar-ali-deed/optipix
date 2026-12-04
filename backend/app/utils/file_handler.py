import os
import shutil
import tempfile
import uuid
from pathlib import Path
from typing import Iterable


class EphemeralStorage:
    """Creates isolated per-request temporary workspaces and guarantees deletion."""

    @staticmethod
    def create_temp_dir(prefix: str = "optipix_") -> Path:
        path = Path(tempfile.mkdtemp(prefix=prefix))
        return path

    @staticmethod
    def safe_temp_file(temp_dir: Path, extension: str) -> Path:
        clean_ext = extension.lstrip(".").lower()
        if not clean_ext.isalnum():
            clean_ext = "bin"
        filename = f"{uuid.uuid4().hex}.{clean_ext}"
        target = (temp_dir / filename).resolve()
        if temp_dir.resolve() not in target.parents:
            raise ValueError("Invalid path resolution detected.")
        return target

    @staticmethod
    def sanitize_download_name(original_filename: str | None, new_ext: str, suffix: str = "") -> str:
        stem = "image"
        if original_filename:
            raw_stem = Path(original_filename).stem
            safe_chars = "".join(c if (c.isalnum() or c in "-_") else "_" for c in raw_stem).strip("_")
            if safe_chars:
                stem = safe_chars[:60]
        clean_ext = new_ext.lstrip(".").lower()
        tag = f"_{suffix}" if suffix else ""
        return f"{stem}{tag}.{clean_ext}"

    @staticmethod
    def cleanup_paths(paths: Iterable[Path | str]) -> None:
        for p in paths:
            try:
                path_obj = Path(p)
                if path_obj.is_dir():
                    shutil.rmtree(path_obj, ignore_errors=True)
                elif path_obj.exists():
                    os.remove(path_obj)
            except Exception:
                pass
