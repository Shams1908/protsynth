"""Database-derived analytics overview endpoint (P2)."""

from fastapi import APIRouter, Depends

from app.api.deps import get_analytics_service
from app.modules.analytics.service import AnalyticsService
from app.schemas.analytics import AnalyticsOverviewRead

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get(
    "/overview",
    response_model=AnalyticsOverviewRead,
    summary="Distribution analytics over persisted records",
)
def get_analytics_overview(
    service: AnalyticsService = Depends(get_analytics_service),
) -> AnalyticsOverviewRead:
    """Return grouped distributions over persisted records.

    Only distributions reliably computable from stored columns are returned.
    Time-series are intentionally not exposed (no portable cross-database date
    bucketing), and missing values are preserved as explicit categories.
    """
    return service.overview()