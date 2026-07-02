from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.api.routes import auth
from app.core.config import settings
from app.core.database import create_database_tables
from app.seed import seed_default_templates, seed_initial_admin


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.local_storage_path.mkdir(parents=True, exist_ok=True)
    await create_database_tables()
    await seed_default_templates()
    await seed_initial_admin()
    yield


app = FastAPI(
    title="Fraction Labs HRM API",
    version="0.1.0",
    description="Candidate onboarding and hiring operations API.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(api_router, prefix=settings.api_prefix)
app.mount("/storage", StaticFiles(directory=settings.local_storage_path), name="storage")


@app.get("/health", tags=["System"])
async def health() -> dict[str, str]:
    return {"status": "healthy", "service": settings.app_name}


@app.get("/", include_in_schema=False)
async def root() -> dict[str, str]:
    return {"message": "Fraction Labs HRM API", "docs": "/docs"}
