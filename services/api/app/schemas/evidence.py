"""Pydantic schemas for Evidence entities."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import VerificationStatus


class EvidenceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    entity_type: str
    entity_id: str
    publication_id: str | None = None
    evidence_type: str
    extracted_claim: str
    source_excerpt: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
    provenance: dict[str, Any] = Field(default_factory=dict)
