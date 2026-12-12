"""Typed DTOs for Europe PMC literature discovery."""

from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, Field


class EuropePmcArticle(BaseModel):
    """Normalized candidate publication record from Europe PMC."""

    external_id: str = Field(
        ..., description="Provider-qualified ID in format 'europe_pmc:{source}:{id}'."
    )
    provider_source: str
    provider_id: str
    title: str
    authors: list[str] = Field(default_factory=list)
    journal: str | None = None
    publication_date: date | None = None
    doi: str | None = None
    abstract: str | None = None
    source_url: str | None = None


class EuropePmcSearchResult(BaseModel):
    """Structured result of a single Europe PMC cursor-paginated search request."""

    query_text: str
    request_url: str
    retrieved_at: datetime
    hit_count: int = 0
    next_cursor_mark: str | None = None
    articles: list[EuropePmcArticle] = Field(default_factory=list)
    raw_payload: dict[str, Any] = Field(default_factory=dict)
