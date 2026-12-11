"""Pydantic schemas for Protein entities."""

from datetime import datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ProteinBase(BaseModel):
    accession: str = Field(..., description="External canonical accession (e.g., UniProt ID).")
    name: str
    organism: str | None = None
    sequence: str | None = None
    sequence_length: int | None = None
    gene_names: list[str] = Field(default_factory=list)
    annotations: dict[str, Any] = Field(default_factory=dict)
    source: str = "unknown"


class ProteinRead(ProteinBase):
    model_config = ConfigDict(from_attributes=True)

    id: str
    sequence_checksum: str | None = None
    retrieved_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class ProteinSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, description="Accession, gene symbol, or protein name.")
    organism: str | None = None
    limit: int = Field(default=20, ge=1, le=100)
    offset: int = Field(default=0, ge=0)


class ProteinSearchCandidate(BaseModel):
    """A non-persisted external search candidate.

    External matches have no internal database identity, so they are returned
    separately from persisted ``ProteinRead`` items. The external accession is
    never overloaded onto an internal primary key.
    """

    source: str
    accession: str
    name: str
    organism: str | None = None
    sequence_length: int | None = None
    sequence_checksum: str | None = None


class ProteinSearchResponse(BaseModel):
    """Paginated persisted matches plus non-persisted external candidates.

    ``items``/``total``/``limit``/``offset`` keep the established pagination
    contract; ``external_candidates`` is an additive, backward-compatible field.
    """

    items: list[ProteinRead] = Field(default_factory=list)
    total: int
    limit: int
    offset: int
    external_candidates: list[ProteinSearchCandidate] = Field(default_factory=list)


class IngestionStatus(StrEnum):
    """Whether an accession-specific ingestion created, updated, or matched a record."""

    CREATED = "created"
    UPDATED = "updated"
    UNCHANGED = "unchanged"


class ProteinIngestionRequest(BaseModel):
    """Input to retrieve and persist one protein by its external accession."""

    accession: str = Field(
        ...,
        min_length=1,
        max_length=64,
        description="External accession to retrieve and persist (e.g., a UniProt accession).",
    )


class ProteinIngestionResponse(BaseModel):
    """Outcome of an accession-specific ingestion (stable internal identifier)."""

    protein_id: str
    accession: str
    status: IngestionStatus
    snapshot_created: bool
    retrieved_at: datetime
