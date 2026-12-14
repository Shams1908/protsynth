"""Pydantic schemas for Evidence, typed LIT-3B experimental claims, extraction runs & review."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.domain.enums import CoordinateSystem
from app.schemas.common import VerificationStatus

ClaimCategory = Literal[
    "construct",
    "mutation",
    "expression_host",
    "experimental_condition",
    "other",
]
AssertionMode = Literal["explicit", "inferred"]
ExtractionRunStatus = Literal["queued", "running", "completed", "failed"]
ExtractorType = Literal["deterministic_rule"]
EvidenceReviewDecision = Literal["verified", "rejected", "disputed"]

_VALID_AA = frozenset("ACDEFGHIKLMNPQRSTVWY*")


# ---------------------------------------------------------------------------
# Strict typed structured claim payloads (extra="forbid" rejects unknown keys)
# ---------------------------------------------------------------------------
class ConstructClaimPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    construct_name: str | None = None
    start_residue: int | None = None
    end_residue: int | None = None
    coordinate_system: CoordinateSystem | None = None
    tags: list[str] = Field(default_factory=list)
    deletions: list[str] = Field(default_factory=list)
    original_text: str = Field(..., min_length=1)
    validation_warnings: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_boundaries(self) -> "ConstructClaimPayload":
        has_start = self.start_residue is not None
        has_end = self.end_residue is not None
        if has_start and self.start_residue <= 0:  # type: ignore[operator]
            raise ValueError("start_residue must be > 0.")
        if has_end and self.end_residue <= 0:  # type: ignore[operator]
            raise ValueError("end_residue must be > 0.")
        if has_start and has_end and self.end_residue < self.start_residue:  # type: ignore[operator]
            raise ValueError("end_residue must be >= start_residue.")
        if (has_start or has_end) and self.coordinate_system is None:
            raise ValueError("coordinate_system is required when residue boundaries are supplied.")
        return self


class MutationClaimPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    wild_type: str = Field(..., min_length=1, max_length=1)
    position: int = Field(..., gt=0)
    mutant: str = Field(..., min_length=1, max_length=1)
    coordinate_system: CoordinateSystem
    original_text: str = Field(..., min_length=1)
    validation_warnings: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_residues(self) -> "MutationClaimPayload":
        wt = self.wild_type.upper()
        mut = self.mutant.upper()
        if wt not in _VALID_AA or wt == "*":
            raise ValueError(f"Invalid wild_type amino acid: '{self.wild_type}'.")
        if mut not in _VALID_AA:
            raise ValueError(f"Invalid mutant amino acid: '{self.mutant}'.")
        if wt == mut:
            raise ValueError("wild_type and mutant amino acids must differ.")
        self.wild_type = wt
        self.mutant = mut
        return self


class ExpressionHostClaimPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    host_name: str = Field(..., min_length=1)
    host_strain: str | None = None
    expression_system: str | None = None
    original_text: str = Field(..., min_length=1)


class ExperimentalConditionClaimPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    condition_type: str = Field(..., min_length=1)
    value: float | str
    unit: str = Field(..., min_length=1)
    associated_construct_or_variant: str | None = None
    original_text: str = Field(..., min_length=1)
    validation_warnings: list[str] = Field(default_factory=list)


def validate_structured_payload(category: ClaimCategory, payload: dict[str, Any]) -> dict[str, Any]:
    """Validate and normalize a structured payload against its category schema."""
    if category == "construct":
        return ConstructClaimPayload.model_validate(payload).model_dump(mode="json")
    if category == "mutation":
        return MutationClaimPayload.model_validate(payload).model_dump(mode="json")
    if category == "expression_host":
        return ExpressionHostClaimPayload.model_validate(payload).model_dump(mode="json")
    if category == "experimental_condition":
        return ExperimentalConditionClaimPayload.model_validate(payload).model_dump(mode="json")
    if not isinstance(payload, dict):
        raise ValueError("Structured payload must be a JSON object.")
    return payload


# ---------------------------------------------------------------------------
# API Read / Request / Response Schemas
# ---------------------------------------------------------------------------
class EvidenceSourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    evidence_id: str
    extraction_run_id: str | None = None
    publication_id: str
    full_text_version_id: str
    paragraph_id: str
    source_snapshot_id: str
    quote_text: str
    quote_char_start: int
    quote_char_end: int
    paragraph_text: str | None = None
    paragraph_key: str | None = None
    section_path: str | None = None
    section_type: str | None = None
    section_heading: str | None = None
    created_at: datetime


class ExtractionRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    protein_id: str
    publication_id: str
    full_text_version_id: str
    status: ExtractionRunStatus
    extractor_type: ExtractorType
    extractor_version: str
    model_name: str | None = None
    prompt_version: str | None = None
    selected_section_types: list[str] = Field(default_factory=list)
    input_paragraph_count: int = 0
    claims_created: int = 0
    claims_reused: int = 0
    error_code: str | None = None
    error_message: str | None = None
    started_at: datetime | None = None
    finished_at: datetime | None = None
    created_at: datetime


class EvidenceRead(BaseModel):
    """Backward-compatible Evidence read schema extended with LIT-3B fields."""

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

    # Additive LIT-3B fields (nullable/defaulted for legacy rows)
    extraction_run_id: str | None = None
    claim_category: ClaimCategory | None = None
    structured_payload: dict[str, Any] | None = None
    corrected_payload: dict[str, Any] | None = None
    assertion_mode: AssertionMode = "explicit"
    claim_fingerprint: str | None = None
    version: int = 0
    source_count: int = 0
    created_at: datetime | None = None


class EvidenceSummaryRead(BaseModel):
    """Database-aggregated Evidence counts across the complete matching dataset."""

    entity_type: str
    entity_id: str
    total: int
    by_verification_status: dict[str, int] = Field(default_factory=dict)
    by_claim_category: dict[str, int] = Field(default_factory=dict)


class EvidenceReviewHistoryEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    entity_type: str
    entity_id: str
    reviewer: str
    review_status: str
    previous_status: str | None = None
    record_type: str
    review_notes: str | None = None
    reviewed_at: datetime


class EvidenceDetailRead(EvidenceRead):
    """Enriched Evidence detail response including sources, extraction run, and review history."""

    extraction_run: ExtractionRunRead | None = None
    sources: list[EvidenceSourceRead] = Field(default_factory=list)
    review_history: list[EvidenceReviewHistoryEntryRead] = Field(default_factory=list)


class ExtractEvidenceRequest(BaseModel):
    full_text_version_number: int | None = Field(
        default=None,
        ge=1,
        description="Specific immutable full-text version number; defaults to latest.",
    )
    selected_section_types: list[str] = Field(
        default_factory=lambda: ["methods", "results", "abstract"],
        min_length=1,
        description="Section types eligible for candidate paragraph selection.",
    )
    force: bool = Field(
        default=False,
        description="Always execute a new extraction run even if a prior completed run exists.",
    )


class ExtractEvidenceResponse(BaseModel):
    run: ExtractionRunRead
    claims_created: int
    claims_reused: int
    sources_attached: int
    items: list[EvidenceRead] = Field(default_factory=list)


class EvidenceReviewRequest(BaseModel):
    expected_version: int = Field(
        ..., ge=0, description="Optimistic-locking version from the loaded Evidence record."
    )
    decision: EvidenceReviewDecision | None = Field(
        default=None,
        description="New verification status ('verified', 'rejected', 'disputed'). "
        "Omit to add an annotation without changing status.",
    )
    reviewer: str | None = Field(default=None, max_length=128)
    notes: str | None = Field(default=None, max_length=4000)
    corrected_payload: dict[str, Any] | None = Field(
        default=None,
        description=(
            "Optional human-corrected structured payload (validated against claim_category; "
            "original structured_payload is never overwritten)."
        ),
    )

    @model_validator(mode="after")
    def _require_action(self) -> "EvidenceReviewRequest":
        if (
            self.decision is None
            and not (self.notes and self.notes.strip())
            and (self.corrected_payload is None)
        ):
            raise ValueError(
                "Review request must provide a decision, non-empty notes, or corrected_payload."
            )
        return self
