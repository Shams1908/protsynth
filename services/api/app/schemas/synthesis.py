"""Pydantic schemas for evidence-grounded AI synthesis (BL-09).

Synthesis is persisted as a ``ProcessingRun`` of type ``ai_synthesis``. These
schemas describe the user-facing synthesis record. AI findings are *never*
marked approved here; they enter the review workflow as ``pending``.
"""

from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.ai.providers.base import EvidenceCitation
from app.domain.enums import RunStatus, SupportStatus


class SynthesisRequest(BaseModel):
    """A research question scoped to one persisted protein or one dossier."""

    research_question: str = Field(..., min_length=1, max_length=10_000)
    protein_id: str | None = Field(default=None, description="Internal protein UUID.")
    dossier_id: str | None = Field(default=None, description="Internal dossier UUID.")
    submitted_by: str | None = Field(default=None, max_length=128)

    @model_validator(mode="after")
    def _one_scope(self) -> "SynthesisRequest":
        if bool(self.protein_id) == bool(self.dossier_id):
            raise ValueError("Provide exactly one of protein_id or dossier_id.")
        return self


class SynthesisFindingRead(BaseModel):
    """A structured AI finding with its validated evidence citations."""

    finding_id: str | None = None
    statement: str
    finding_type: str
    citations: list[EvidenceCitation] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)
    support_status: SupportStatus = SupportStatus.UNASSESSED


class SynthesisRead(BaseModel):
    """A persisted, evidence-grounded synthesis result."""

    id: str
    dossier_id: str | None = None
    protein_id: str | None = None
    research_question: str
    status: RunStatus
    provider: str | None = None
    model: str | None = None
    prompt_version: str | None = None
    synthesis_version: str | None = None
    summary: str | None = None
    findings: list[SynthesisFindingRead] = Field(default_factory=list)
    cited_evidence_ids: list[str] = Field(default_factory=list)
    evidence_ids_used: list[str] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    missing_evidence: list[str] = Field(default_factory=list)
    suggested_follow_ups: list[str] = Field(default_factory=list)
    error_code: str | None = None
    error_message: str | None = None
    review_required: bool = True
    superseded_by: str | None = None
    created_at: datetime