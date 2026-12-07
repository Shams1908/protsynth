"""Abstract AI provider interface for evidence-grounded reasoning."""

from abc import ABC, abstractmethod
from typing import Any

from pydantic import BaseModel, Field


class EvidenceContextItem(BaseModel):
    """Single supplied evidence item with mandatory provenance identifier."""

    evidence_id: str
    publication_id: str | None = None
    excerpt: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class StructuredResearchRequest(BaseModel):
    """Structured input passed to an AI provider."""

    task: str
    question: str
    evidence_context: list[EvidenceContextItem] = Field(default_factory=list)
    output_schema_name: str = "research_synthesis"


class UsageMetadata(BaseModel):
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None


class StructuredResearchResponse(BaseModel):
    """Structured output returned by an AI provider with explicit citations."""

    provider: str
    model: str
    summary: str
    cited_evidence_ids: list[str] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)
    usage: UsageMetadata = Field(default_factory=UsageMetadata)


class AIProviderError(Exception):
    """Raised when an AI provider fails, times out, or is misconfigured."""


class AIProvider(ABC):
    """Abstract base class for LLM providers (e.g., Agnes 3.0 Flash, Mock)."""

    @abstractmethod
    async def synthesize(
        self, request: StructuredResearchRequest
    ) -> StructuredResearchResponse:
        """Synthesize a response strictly from supplied evidence context."""
