"""Pydantic schemas for Protein entities."""

from datetime import datetime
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
