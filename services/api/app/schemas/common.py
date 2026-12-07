"""Shared Pydantic schemas for envelopes, pagination, and scientific enums."""

from enum import StrEnum
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class VerificationStatus(StrEnum):
    """Explicit human/system verification state, separate from numeric confidence."""

    UNVERIFIED = "unverified"
    VERIFIED = "verified"
    REJECTED = "rejected"
    DISPUTED = "disputed"


class StructureType(StrEnum):
    """Explicit distinction between experimental and predicted 3D structures."""

    EXPERIMENTAL = "experimental"
    PREDICTED = "predicted"
    UNKNOWN = "unknown"


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)
    request_id: str | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    environment: str


class ReadinessResponse(BaseModel):
    status: str
    database: str
    ai_provider: str
