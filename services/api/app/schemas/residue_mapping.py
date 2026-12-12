"""Pydantic schemas for ResidueMapping entities.

A residue position is never accepted without an explicit coordinate system, so
``ResidueMappingCreate`` requires both frames. ``ResidueMappingRead`` keeps the
frame columns optional so that rows predating this contract remain readable.
"""

from pydantic import BaseModel, ConfigDict, Field

from app.domain.enums import CoordinateSystem
from app.schemas.common import VerificationStatus


class ResidueMappingCreate(BaseModel):
    protein_id: str
    construct_id: str | None = None
    structure_id: str | None = None
    source_residue: int
    target_residue: int
    source_coordinate_system: CoordinateSystem
    target_coordinate_system: CoordinateSystem
    mapping_method: str
    chain_id: str | None = None
    insertion_code: str | None = None
    reference_sequence_checksum: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)


class ResidueMappingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    protein_id: str
    construct_id: str | None = None
    structure_id: str | None = None
    source_residue: int
    target_residue: int
    source_coordinate_system: CoordinateSystem | None = None
    target_coordinate_system: CoordinateSystem | None = None
    mapping_method: str
    chain_id: str | None = None
    insertion_code: str | None = None
    reference_sequence_checksum: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
