"""Pydantic schemas for Structure entities."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import StructureType


class StructureRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    protein_id: str
    construct_id: str | None = None
    pdb_id: str | None = None
    structure_type: StructureType = StructureType.UNKNOWN
    experimental_method: str | None = None
    resolution: float | None = None
    source: str = "unknown"
    chain_id: str | None = None
    sequence_coverage: float | None = None
    structure_url: str | None = None
    provenance: dict[str, Any] | None = None


class StructureCoordinatesRead(BaseModel):
    """Coordinates retrieved through the backend for one persisted structure.

    The internal ``structure_id``/``protein_id`` identify ProtSynth resources;
    ``pdb_id`` is the external RCSB identifier and is kept separate from them.
    """

    structure_id: str
    protein_id: str
    pdb_id: str
    format: str = Field(default="pdb", description="Coordinate serialization format.")
    coordinates: str = Field(..., min_length=1, description="Raw coordinate file text.")
    source: str
    source_url: str | None = None
    retrieved_at: datetime
    provenance: dict[str, Any] | None = None
