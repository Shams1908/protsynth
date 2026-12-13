"""Pydantic schemas for Publication, LIT-1 discovery, and LIT-2 relevance & full-text."""

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

RelevanceTier = Literal["unassessed", "low", "medium", "high"]
FullTextOutcome = Literal[
    "succeeded",
    "unchanged",
    "unavailable_no_pmcid",
    "restricted_not_oa",
    "unavailable_upstream",
    "oversized_payload",
    "parse_failed",
    "fetch_failed_retryable",
]


class PublicationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    external_id: str
    title: str
    authors: list[str] = Field(default_factory=list)
    journal: str | None = None
    publication_date: date | None = None
    doi: str | None = None
    abstract: str | None = None
    source_url: str | None = None
    pmcid: str | None = None
    is_open_access: bool | None = None
    in_epmc: bool | None = None
    keywords: list[str] = Field(default_factory=list)


class RelevanceSignalRead(BaseModel):
    signal_type: str
    field: str
    matched_token: str
    weight: float
    polarity: Literal["positive", "negative", "ambiguous", "diagnostic"]
    note: str


class ProteinPublicationRead(PublicationRead):
    """Candidate publication linked to a protein with provenance and heuristic relevance."""

    protein_id: str
    publication_id: str
    source_name: str
    query_text: str
    source_snapshot_id: str | None = None
    retrieved_at: datetime
    candidate_status: Literal["candidate_publication"] = "candidate_publication"
    relevance_tier: RelevanceTier = "unassessed"
    relevance_score: float | None = None
    relevance_signals: list[RelevanceSignalRead] | None = None
    relevance_rule_version: str | None = None
    relevance_assessed_at: datetime | None = None
    scoring_method: Literal["deterministic_heuristic"] = "deterministic_heuristic"
    is_scientifically_validated: Literal[False] = False
    latest_full_text_version_number: int | None = None
    latest_retrieval_outcome: FullTextOutcome | None = None


class LiteratureSearchRequest(BaseModel):
    protein_id: str = Field(..., min_length=1, description="Internal UUID of a persisted Protein.")
    additional_terms: list[str] = Field(
        default_factory=list,
        max_length=10,
        description="Optional extra search terms combined with protein identity.",
    )
    include_organism: bool = Field(
        default=True,
        description="Whether to narrow the Europe PMC query with the protein's organism.",
    )
    page_size: int = Field(default=20, ge=1, le=100)
    cursor_mark: str = Field(
        default="*",
        min_length=1,
        description="Europe PMC cursorMark ('*' for first page).",
    )


class LiteratureSearchResponse(BaseModel):
    protein_id: str
    source: str
    query_text: str
    source_snapshot_id: str
    retrieved_at: datetime
    hit_count: int
    next_cursor_mark: str | None = None
    created_publications: int
    linked_publications: int
    candidate_status: Literal["candidate_publication"] = "candidate_publication"
    items: list[PublicationRead] = Field(default_factory=list)


class RelevanceAssessmentRequest(BaseModel):
    force: bool = Field(
        default=False,
        description="Recompute relevance even when metadata hashes and rule version are unchanged.",
    )


class RelevanceAssessmentResponse(BaseModel):
    protein_id: str
    rule_version: str
    scoring_method: Literal["deterministic_heuristic"] = "deterministic_heuristic"
    is_scientifically_validated: Literal[False] = False
    assessed_count: int
    skipped_count: int
    items: list[ProteinPublicationRead] = Field(default_factory=list)


class FullTextRetrievalRequest(BaseModel):
    force: bool = Field(
        default=False,
        description="Fetch from Europe PMC even if an immutable full-text version already exists.",
    )


class PublicationSectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_text_version_id: str
    parent_section_id: str | None = None
    section_index: int
    section_path: str
    heading: str | None = None
    section_type: str


class PublicationParagraphRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_text_version_id: str
    section_id: str
    section_paragraph_index: int
    document_paragraph_index: int
    paragraph_key: str
    text: str
    char_start: int
    char_end: int
    xref_rids: list[str] = Field(default_factory=list)


class PublicationFullTextVersionSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    publication_id: str
    version_number: int
    source_snapshot_id: str
    pmcid: str
    source_name: str
    content_hash: str
    parser_version: str
    license_url: str | None = None
    license_text: str | None = None
    copyright_statement: str | None = None
    retrieved_at: datetime
    created_at: datetime


class PublicationFullTextVersionRead(PublicationFullTextVersionSummaryRead):
    tables: list[dict[str, Any]] = Field(default_factory=list)
    figures: list[dict[str, Any]] = Field(default_factory=list)
    references: list[dict[str, Any]] = Field(default_factory=list)
    sections: list[PublicationSectionRead] = Field(default_factory=list)
    paragraphs: list[PublicationParagraphRead] = Field(default_factory=list)


class FullTextAttemptRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    publication_id: str
    pmcid: str | None = None
    source_name: str
    outcome: FullTextOutcome
    is_permanent: bool
    source_snapshot_id: str | None = None
    full_text_version_id: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    attempted_at: datetime


class FullTextRetrievalResponse(BaseModel):
    attempt: FullTextAttemptRead | None = None
    version: PublicationFullTextVersionRead | None = None
    used_cached_version: bool = False


class FullTextHistoryRead(BaseModel):
    publication_id: str
    versions: list[PublicationFullTextVersionSummaryRead] = Field(default_factory=list)
    attempts: list[FullTextAttemptRead] = Field(default_factory=list)
