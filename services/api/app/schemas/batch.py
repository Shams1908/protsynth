"""Pydantic schemas for batch processing (BL-13)."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.domain.enums import BatchItemStatus, BatchJobStatus

#: Only genuinely reusable, deterministic workflows are exposed as batch types.
BatchJobType = Literal["protein_ingestion"]

#: Single source of truth for the batch size limit. Enforced here at the request
#: schema boundary and again in ``BatchService`` as defense in depth.
MAX_BATCH_ITEMS = 50


class BatchItemInput(BaseModel):
    """A single batch input item (one external accession to ingest)."""

    accession: str = Field(..., min_length=1, max_length=64)

    @field_validator("accession")
    @classmethod
    def _strip(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("accession must not be blank")
        return stripped


class BatchCreateRequest(BaseModel):
    """Submit a batch of items for an existing deterministic workflow."""

    job_type: BatchJobType = "protein_ingestion"
    items: list[BatchItemInput] = Field(
        ..., min_length=1, max_length=MAX_BATCH_ITEMS
    )
    idempotency_key: str | None = Field(default=None, max_length=128)
    submitted_by: str | None = Field(default=None, max_length=128)


class BatchItemRead(BaseModel):
    id: str
    sequence_index: int
    item_key: str
    status: BatchItemStatus
    attempts: int
    retryable: bool
    input_payload: dict[str, Any] | None = None
    result_payload: dict[str, Any] | None = None
    error_code: str | None = None
    error_message: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None


class BatchJobRead(BaseModel):
    """Job-level progress derived entirely from persisted item state."""

    id: str
    job_type: str
    status: BatchJobStatus
    total_items: int
    completed_items: int
    failed_items: int
    skipped_items: int
    progress: float = Field(..., ge=0.0, le=1.0)
    cancel_requested: bool = False
    error_message: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    completed_at: datetime | None = None


class BatchJobDetailRead(BatchJobRead):
    items: list[BatchItemRead] = Field(default_factory=list)