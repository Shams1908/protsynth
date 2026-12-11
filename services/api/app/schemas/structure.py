"""Pydantic schemas for Structure entities."""

from typing import Any

from pydantic import BaseModel, ConfigDict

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
