"""Research Copilot agent skeleton enforcing provenance-only synthesis."""

from app.ai.providers.base import (
    AIProvider,
    EvidenceContextItem,
    StructuredResearchRequest,
    StructuredResearchResponse,
)


class ResearchAgent:
    """Synthesizes answers strictly from supplied evidence records."""

    def __init__(self, provider: AIProvider) -> None:
        self.provider = provider

    async def answer_with_evidence(
        self, question: str, evidence_items: list[EvidenceContextItem]
    ) -> StructuredResearchResponse:
        request = StructuredResearchRequest(
            task="research_copilot_synthesis",
            question=question,
            evidence_context=evidence_items,
            output_schema_name="research_copilot_response",
        )
        return await self.provider.synthesize(request)
