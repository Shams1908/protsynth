"""Pydantic schemas for the human-in-the-loop review workflow (BL-11).

Review decisions are stored on the append-only ``ReviewRecord`` audit trail; the
current decision state lives on ``Finding.review_status``. Schemas here keep the
original finding, its evidence references, and the AI provenance visible
alongside the researcher's decisions.
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.ai.providers.base import EvidenceCitation
from app.domain.enums import ReviewRecordType, ReviewStatus, SupportStatus
from app.schemas.evidence import EvidenceRead
from app.schemas.processing_run import ProcessingRunRead

#: Transition map enforced by the review service. A decided finding may move to
#: another decision but can never silently return to ``pending``.
ALLOWED_REVIEW_TRANSITIONS: dict[ReviewStatus, set[ReviewStatus]] = {
    ReviewStatus.PENDING: {ReviewStatus.APPROVED, ReviewStatus.REJECTED, ReviewStatus.REVISED},
    ReviewStatus.APPROVED: {ReviewStatus.REJECTED, ReviewStatus.REVISED},
    ReviewStatus.REJECTED: {ReviewStatus.APPROVED, ReviewStatus.REVISED},
    ReviewStatus.REVISED: {ReviewStatus.APPROVED, ReviewStatus.REJECTED},
}


class ReviewDecisionRequest(BaseModel):
    """A researcher's decision about one finding.

    ``pending`` is not a valid decision target; ``revised`` requires a corrected
    statement. ``expected_version`` enables optimistic concurrency control.
    """

    decision: ReviewStatus
    reviewer: str | None = Field(default=None, max_length=128)
    notes: str | None = Field(default=None, max_length=10_000)
    revised_statement: str | None = Field(default=None, max_length=100_000)
    expected_version: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def _validate_decision(self) -> "ReviewDecisionRequest":
        if self.decision is ReviewStatus.PENDING:
            raise ValueError("A decision cannot be 'pending'; it is the initial state only.")
        if self.decision is ReviewStatus.REVISED and not (
            self.revised_statement and self.revised_statement.strip()
        ):
            raise ValueError("A 'revised' decision requires a non-empty revised_statement.")
        return self


class ReviewAnnotationRequest(BaseModel):
    """A qualifier added by a reviewer without changing the decision state."""

    notes: str = Field(..., min_length=1, max_length=10_000)
    reviewer: str | None = Field(default=None, max_length=128)


class ReviewHistoryEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    record_type: ReviewRecordType
    reviewer: str
    previous_status: ReviewStatus | None = None
    review_status: ReviewStatus
    review_notes: str | None = None
    reviewed_at: datetime


class ResolvedCitationRead(BaseModel):
    """One AI citation resolved against the persisted evidence set."""

    evidence_id: str
    quote: str
    evidence: EvidenceRead | None = None


class ReviewItemRead(BaseModel):
    """A reviewable system/AI finding with its original, unmodified provenance."""

    finding_id: str
    dossier_id: str
    protein_id: str | None = None
    statement: str
    revised_statement: str | None = None
    finding_type: str
    support_status: SupportStatus
    review_status: ReviewStatus
    version: int
    citations: list[EvidenceCitation] = Field(default_factory=list)
    resolved_citations: list[ResolvedCitationRead] = Field(default_factory=list)
    missing_evidence_ids: list[str] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)
    run: ProcessingRunRead | None = None
    created_at: datetime


class ReviewDetailRead(ReviewItemRead):
    history: list[ReviewHistoryEntryRead] = Field(default_factory=list)