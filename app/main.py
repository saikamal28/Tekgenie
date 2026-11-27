from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.database.session import SessionLocal
from app.core.config import settings
from app.api.v1.router import api_router

app = FastAPI(
    title=settings.APP_NAME,
    version="1.7.0",
    description="TekGenie Proctor API phases 1-7",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(
    api_router,
    prefix=settings.API_V1_PREFIX
)


@app.get("/health", tags=["Health"])
def health():
    return {
        "status": "ok",
        "service": "tekgenie-proctor-api"
    }


@app.get("/health/ready", tags=["Health"])
def readiness():
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))

        return {
            "status": "ready",
            "database": "connected"
        }

    except Exception:
        from fastapi import HTTPException

        raise HTTPException(
            status_code=503,
            detail="Database is unavailable"
        )