"""Pydantic schemas for Finding entities.

A ``FindingCreate`` deliberately omits ``support_status`` and ``review_status``:
generated findings always start ``unassessed`` and ``pending`` and those fields
are set by the repository, never by the caller.
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.ai.providers.base import EvidenceCitation
from app.domain.enums import ReviewStatus, SupportStatus


class FindingCreate(BaseModel):
    """Input for a system-generated finding grounded in an evidence set."""

    dossier_id: str
    run_id: str | None = None
    statement: str = Field(..., min_length=1)
    finding_type: str = Field(..., min_length=1)
    citations: list[EvidenceCitation] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)


class FindingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    dossier_id: str
    run_id: str | None = None
    statement: str
    revised_statement: str | None = None
    finding_type: str
    citations: list[EvidenceCitation] = Field(default_factory=list)
    support_status: SupportStatus = SupportStatus.UNASSESSED
    review_status: ReviewStatus = ReviewStatus.PENDING
    uncertainties: list[str] = Field(default_factory=list)
    created_at: datetime
