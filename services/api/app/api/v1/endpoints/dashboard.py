"""Dashboard summary endpoint (P2)."""

from fastapi import APIRouter, Depends

from app.api.deps import get_dashboard_service
from app.modules.dashboard.service import DashboardService
from app.schemas.dashboard import DashboardSummaryRead

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get(
    "/summary",
    response_model=DashboardSummaryRead,
    summary="Summary of persisted records and recent activity",
)
def get_dashboard_summary(
    service: DashboardService = Depends(get_dashboard_service),
) -> DashboardSummaryRead:
    """Return persisted counts plus recent proteins and dossiers.

    Counts are real aggregates over persisted rows. Recent lists use actual DB
    timestamps and are bounded by a documented window; an empty database returns
    zero counts and empty collections.
    """
    return service.summary()