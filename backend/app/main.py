from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.formparsers import MultiPartParser

from app.config import get_settings
from app.routers import batch, compressor, converter, cropper, health, resizer

settings = get_settings()
# Keep uploads below the configured size limit in volatile memory, not disk spools.
MultiPartParser.spool_max_size = (settings.MAX_UPLOAD_MB + 1) * 1024 * 1024

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="High-performance, zero-retention image compression, resizing, conversion, and cropping API.",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
    expose_headers=[
        "Content-Disposition",
        "X-Original-Size",
        "X-Processed-Size",
        "X-Saved-Percent",
        "X-Output-Format",
        "X-Width",
        "X-Height",
        "X-Batch-Summary",
    ],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected image processing error occurred."},
    )


app.include_router(health.router)
app.include_router(compressor.router)
app.include_router(resizer.router)
app.include_router(converter.router)
app.include_router(cropper.router)
app.include_router(batch.router)
