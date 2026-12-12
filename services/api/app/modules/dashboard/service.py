"""Dashboard summary orchestration (P2).

Aggregates persisted record counts and recent activity for the operational
dashboard. All values come from real database queries; nothing is fabricated.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.repositories.dossier_repository import DossierRepository
from app.repositories.evidence_repository import EvidenceRepository
from app.repositories.protein_repository import ProteinRepository
from app.repositories.structure_repository import StructureRepository
from app.schemas.dashboard import DashboardCounts, DashboardSummaryRead
from app.schemas.dossier import DossierRead
from app.schemas.protein import ProteinRead

__all__ = ["RECENT_LIMIT", "RECENT_WINDOW_DAYS", "DashboardService"]

#: Recent-activity window in calendar days. "Recent" proteins/dossiers are those
#: whose real DB timestamp (protein ``created_at`` / dossier ``updated_at``) falls
#: within this window. Documented so the UI can explain the scope.
RECENT_WINDOW_DAYS = 30
#: Maximum number of records returned per recent list.
RECENT_LIMIT = 5


class DashboardService:
    """Build the dashboard summary from repository aggregates."""

    def __init__(
        self,
        protein_repository: ProteinRepository,
        dossier_repository: DossierRepository,
        evidence_repository: EvidenceRepository,
        structure_repository: StructureRepository,
    ) -> None:
        self._proteins = protein_repository
        self._dossiers = dossier_repository
        self._evidence = evidence_repository
        self._structures = structure_repository

    def summary(self) -> DashboardSummaryRead:
        """Return persisted counts plus recent proteins and dossiers."""
        since = datetime.now(UTC) - timedelta(days=RECENT_WINDOW_DAYS)
        recent_proteins = self._proteins.list_recent_created(since, RECENT_LIMIT)
        recent_dossiers = self._dossiers.list_recent_updated(since, RECENT_LIMIT)

        return DashboardSummaryRead(
            counts=DashboardCounts(
                proteins=self._proteins.count_all(),
                dossiers=self._dossiers.count_all(),
                evidence=self._evidence.count_all(),
                structures=self._structures.count_all(),
            ),
            recent_window_days=RECENT_WINDOW_DAYS,
            recent_proteins=[ProteinRead.model_validate(item) for item in recent_proteins],
            recent_dossiers=[DossierRead.model_validate(item) for item in recent_dossiers],
        )