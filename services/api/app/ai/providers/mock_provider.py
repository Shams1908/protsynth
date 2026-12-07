"""Deterministic mock AI provider for local development and automated tests."""

from app.ai.providers.base import (
    AIProvider,
    StructuredResearchRequest,
    StructuredResearchResponse,
    UsageMetadata,
)


class MockAIProvider(AIProvider):
    """Returns deterministic, non-fabricated responses citing only supplied evidence."""

    def __init__(self, model: str = "agnes-3.0-flash") -> None:
        self.model = model

    async def synthesize(
        self, request: StructuredResearchRequest
    ) -> StructuredResearchResponse:
        cited_ids = [item.evidence_id for item in request.evidence_context]
        if not cited_ids:
            return StructuredResearchResponse(
                provider="mock",
                model=self.model,
                summary=(
                    "[MOCK PROVIDER] No evidence items were supplied; "
                    "unable to synthesize scientific claims."
                ),
                cited_evidence_ids=[],
                uncertainties=["No supporting evidence provided in request context."],
                usage=UsageMetadata(prompt_tokens=0, completion_tokens=0, total_tokens=0),
            )

        return StructuredResearchResponse(
            provider="mock",
            model=self.model,
            summary=(
                f"[MOCK PROVIDER] Synthesized {len(cited_ids)} supplied evidence item(s) "
                f"for task '{request.task}'."
            ),
            cited_evidence_ids=cited_ids,
            uncertainties=["Mock provider output; replace with live Agnes provider in production."],
            usage=UsageMetadata(prompt_tokens=0, completion_tokens=0, total_tokens=0),
        )
