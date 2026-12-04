from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routers import health
from app.utils.rate_limiter import rate_limiter

settings = get_settings()

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="High-performance, zero-retention image compression, resizing, conversion, and cropping API.",
    docs_url="/docs",
    redoc_url="/redoc",
)

# Strict CORS allowing only configured frontend domains (Vercel + Custom Domains)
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

# Stage 2 routers will be registered directly below:
# from app.routers import compressor, resizer, converter, cropper, batch
