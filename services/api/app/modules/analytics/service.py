"""Database-derived analytics overview orchestration (P2).

Aggregates persisted records into distributions. Only statistics that are
reliably computable from stored columns are produced; no trends, inferred
metadata, or illustrative values are fabricated.
"""

from __future__ import annotations

from typing import Any

from app.models.dossier import Dossier
from app.models.evidence import Evidence
from app.models.protein import Protein
from app.models.structure import Structure
from app.repositories.dossier_repository import DossierRepository
from app.repositories.evidence_repository import EvidenceRepository
from app.repositories.protein_repository import ProteinRepository
from app.repositories.structure_repository import StructureRepository
from app.schemas.analytics import (
    AnalyticsOverviewRead,
    DossierAnalytics,
    DossierStatusCount,
    EvidenceAnalytics,
    OrganismCount,
    ProteinAnalytics,
    SourceCount,
    StructureAnalytics,
    StructureTypeCount,
    VerificationStatusCount,
)

__all__ = ["AnalyticsService"]


def _ordered(rows: list[tuple[Any, int]]) -> list[tuple[Any, int]]:
    """Deterministic order: highest count first, then value ascending.

    Sorting in Python (rather than SQL) keeps ordering identical across SQLite
    and PostgreSQL, including how a ``null`` category is placed.
    """
    return sorted(rows, key=lambda row: (-row[1], str(row[0]) if row[0] is not None else ""))


class AnalyticsService:
    """Build the analytics overview from repository aggregates."""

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

    def overview(self) -> AnalyticsOverviewRead:
        """Return grouped distributions over persisted records."""
        return AnalyticsOverviewRead(
            proteins=ProteinAnalytics(
                total=self._proteins.count_all(),
                by_organism=[
                    OrganismCount(organism=value, count=count)
                    for value, count in _ordered(
                        self._proteins.group_counts(Protein.organism)
                    )
                ],
                by_source=[
                    SourceCount(source=value, count=count)
                    for value, count in _ordered(self._proteins.group_counts(Protein.source))
                ],
            ),
            dossiers=DossierAnalytics(
                total=self._dossiers.count_all(),
                by_status=[
                    DossierStatusCount(status=value, count=count)
                    for value, count in _ordered(self._dossiers.group_counts(Dossier.status))
                ],
            ),
            evidence=EvidenceAnalytics(
                total=self._evidence.count_all(),
                by_verification_status=[
                    VerificationStatusCount(verification_status=value, count=count)
                    for value, count in _ordered(
                        self._evidence.group_counts(Evidence.verification_status)
                    )
                ],
            ),
            structures=StructureAnalytics(
                total=self._structures.count_all(),
                by_type=[
                    StructureTypeCount(structure_type=value, count=count)
                    for value, count in _ordered(
                        self._structures.group_counts(Structure.structure_type)
                    )
                ],
                by_source=[
                    SourceCount(source=value, count=count)
                    for value, count in _ordered(
                        self._structures.group_counts(Structure.source)
                    )
                ],
            ),
        )