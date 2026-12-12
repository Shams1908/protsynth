"""FastAPI application factory for ProtSynth."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.endpoints.health import router as health_router
from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.modules.batch.executor import recover_interrupted_batches


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Best-effort startup recovery for interrupted in-process batch jobs.

    In-process execution is not durable across restarts, so any job left
    ``running`` is marked failed (never falsely completed) and its retryable
    items can be retried explicitly. Recovery is guarded so a not-yet-migrated
    database never prevents the API from starting.
    """
    recover_interrupted_batches()
    yield


def create_app() -> FastAPI:
    """Create and configure the ProtSynth FastAPI application."""
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Evidence-driven protein construct and structural intelligence platform.",
        openapi_url="/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    app.include_router(health_router)
    app.include_router(api_v1_router)

    return app


app = create_app()
