"""Pydantic schemas for SourceSnapshot entities (append-only captures)."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class SourceSnapshotCreate(BaseModel):
    source_name: str = Field(..., min_length=1)
    source_identifier: str = Field(..., min_length=1)
    source_url: str | None = None
    retrieved_at: datetime
    content_hash: str | None = None
    payload: dict[str, Any] | None = None
    publication_status: str | None = None


class SourceSnapshotRead(SourceSnapshotCreate):
    model_config = ConfigDict(from_attributes=True)

    id: str
