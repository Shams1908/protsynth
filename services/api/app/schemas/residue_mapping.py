"""Pydantic schemas for ResidueMapping entities."""

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import VerificationStatus


class ResidueMappingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    protein_id: str
    construct_id: str | None = None
    structure_id: str | None = None
    source_residue: int
    target_residue: int
    mapping_method: str
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
