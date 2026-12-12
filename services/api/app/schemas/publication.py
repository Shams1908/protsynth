"""Pydantic schemas for Publication and LIT-1 literature discovery endpoints."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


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


class ProteinPublicationRead(PublicationRead):
    """Candidate publication linked to a protein with first-discovery provenance."""

    protein_id: str
    publication_id: str
    source_name: str
    query_text: str
    source_snapshot_id: str | None = None
    retrieved_at: datetime
    candidate_status: Literal["candidate_publication"] = "candidate_publication"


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
