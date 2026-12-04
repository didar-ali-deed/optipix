from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "OptiPix Image Engine"
    VERSION: str = "1.0.0"
    ENVIRONMENT: str = "production"

    # Security & CORS (restrict to deployed Vercel domain + custom domain)
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:5500"

    # Upload & Decompression Bomb Guardrails
    MAX_UPLOAD_MB: int = 15
    MAX_BATCH_FILES: int = 15
    MAX_IMAGE_PIXELS: int = 40_000_000  # 40 Megapixels max (~8000x5000)
    MAX_DIMENSION: int = 10_000

    # Rate Limiting (per IP)
    RATE_LIMIT_REQUESTS: int = 40
    RATE_LIMIT_WINDOW_SECONDS: int = 60

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_MB * 1024 * 1024

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip().rstrip("/") for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
