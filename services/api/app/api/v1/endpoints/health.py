"""Health and readiness probe endpoints."""

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse

from app.api.deps import get_app_settings
from app.core.config import Settings
from app.db.session import check_database_connectivity
from app.schemas.common import HealthResponse, ReadinessResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Liveness probe")
def health_check(settings: Settings = Depends(get_app_settings)) -> HealthResponse:
    """Return service liveness metadata without making external calls."""
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.protsynth_env,
    )


@router.get("/ready", response_model=ReadinessResponse, summary="Readiness probe")
def readiness_check(settings: Settings = Depends(get_app_settings)) -> JSONResponse:
    """Verify database connectivity and report active AI provider mode."""
    db_ok = check_database_connectivity()
    payload = ReadinessResponse(
        status="ready" if db_ok else "degraded",
        database="connected" if db_ok else "unavailable",
        ai_provider=settings.ai_provider,
    )
    http_status = status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(status_code=http_status, content=payload.model_dump())
