"""Pydantic schemas for the dashboard summary endpoint (P2)."""

from pydantic import BaseModel, Field

from app.schemas.dossier import DossierRead
from app.schemas.protein import ProteinRead


class DashboardCounts(BaseModel):
    """Persisted record counts. Every value is a real aggregate over the DB."""

    proteins: int = Field(ge=0)
    dossiers: int = Field(ge=0)
    evidence: int = Field(ge=0)
    structures: int = Field(ge=0)


class DashboardSummaryRead(BaseModel):
    """Operational dashboard summary derived from persisted records.

    ``recent_proteins`` / ``recent_dossiers`` are bounded by
    ``recent_window_days`` (actual DB timestamps) and ordered newest-first with
    a stable tie-break on the primary key. Empty databases return zero counts
    and empty collections.
    """

    counts: DashboardCounts
    recent_window_days: int = Field(ge=0)
    recent_proteins: list[ProteinRead] = Field(default_factory=list)
    recent_dossiers: list[DossierRead] = Field(default_factory=list)