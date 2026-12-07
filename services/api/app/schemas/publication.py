"""Pydantic schemas for Publication entities."""

from datetime import date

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
