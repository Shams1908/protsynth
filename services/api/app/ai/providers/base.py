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


class EvidenceCitation(BaseModel):
    """A verbatim quote drawn from a supplied evidence item.

    ``quote`` must appear in the cited item's excerpt; ``evidence_id`` must
    reference an item that was actually supplied in the request context.
    """

    evidence_id: str
    quote: str


class StructuredFinding(BaseModel):
    """A structured finding grounded strictly in supplied evidence.

    ``support_status`` is optional: when the provider does not assess it, the
    synthesis layer defaults it honestly (``unassessed`` with citations,
    ``insufficient`` without). It is never promoted to a verified conclusion.
    """

    statement: str
    finding_type: str
    citations: list[EvidenceCitation] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)
    support_status: str | None = None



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
    findings: list[StructuredFinding] = Field(default_factory=list)
    usage: UsageMetadata = Field(default_factory=UsageMetadata)
    # Additive, user-facing synthesis metadata. Optional so existing providers
    # and deterministic mocks remain valid.
    research_question: str | None = None
    limitations: list[str] = Field(default_factory=list)
    missing_evidence: list[str] = Field(default_factory=list)
    suggested_follow_ups: list[str] = Field(default_factory=list)
    synthesis_version: str | None = None


class AIProviderError(Exception):
    """Raised when an AI provider fails, times out, or is misconfigured."""


class AIProviderConfigurationError(AIProviderError):
    """Raised when a provider is selected but not configured with credentials."""


class AIProvider(ABC):
    """Abstract base class for LLM providers (e.g., Agnes 3.0 Flash, Mock)."""

    @abstractmethod
    async def synthesize(
        self, request: StructuredResearchRequest
    ) -> StructuredResearchResponse:
        """Synthesize a response strictly from supplied evidence context."""
