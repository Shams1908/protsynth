"""Pydantic schemas for the database-derived analytics overview (P2).

Only distributions that can be computed reliably from persisted columns are
modelled. There is deliberately no time-series: date bucketing and timezone
semantics differ between SQLite (tests) and PostgreSQL (production) and cannot
be supported portably without dialect-specific SQL, so no trend is fabricated.
"""

from pydantic import BaseModel, Field


class OrganismCount(BaseModel):
    """Protein count per organism. ``organism`` is ``null`` when not recorded."""

    organism: str | None
    count: int = Field(ge=0)


class SourceCount(BaseModel):
    """Record count per source (e.g. ``uniprot``, ``rcsb``)."""

    source: str
    count: int = Field(ge=0)


class DossierStatusCount(BaseModel):
    status: str
    count: int = Field(ge=0)


class VerificationStatusCount(BaseModel):
    verification_status: str
    count: int = Field(ge=0)


class StructureTypeCount(BaseModel):
    structure_type: str
    count: int = Field(ge=0)


class ProteinAnalytics(BaseModel):
    total: int = Field(ge=0)
    by_organism: list[OrganismCount] = Field(default_factory=list)
    by_source: list[SourceCount] = Field(default_factory=list)


class DossierAnalytics(BaseModel):
    total: int = Field(ge=0)
    by_status: list[DossierStatusCount] = Field(default_factory=list)


class EvidenceAnalytics(BaseModel):
    total: int = Field(ge=0)
    by_verification_status: list[VerificationStatusCount] = Field(default_factory=list)


class StructureAnalytics(BaseModel):
    total: int = Field(ge=0)
    by_type: list[StructureTypeCount] = Field(default_factory=list)
    by_source: list[SourceCount] = Field(default_factory=list)


class AnalyticsOverviewRead(BaseModel):
    proteins: ProteinAnalytics
    dossiers: DossierAnalytics
    evidence: EvidenceAnalytics
    structures: StructureAnalytics