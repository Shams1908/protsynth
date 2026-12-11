"""Pydantic schemas for ProcessingRun entities."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.domain.enums import RunStatus


class ProcessingRunCreate(BaseModel):
    """Input to enqueue a processing run (retrieval, extraction, synthesis…)."""

    dossier_id: str | None = None
    run_type: str = Field(..., min_length=1)
    input_payload: dict[str, Any] | None = None
    model_name: str | None = None
    prompt_version: str | None = None
    algorithm_version: str | None = None


class ProcessingRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    dossier_id: str | None = None
    run_type: str
    status: RunStatus
    retryable: bool
    retry_count: int
    error_code: str | None = None
    error_message: str | None = None
    input_payload: dict[str, Any] | None = None
    output_payload: dict[str, Any] | None = None
    model_name: str | None = None
    prompt_version: str | None = None
    algorithm_version: str | None = None
    latency_ms: int | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    started_at: datetime | None = None
    finished_at: datetime | None = None
    created_at: datetime
