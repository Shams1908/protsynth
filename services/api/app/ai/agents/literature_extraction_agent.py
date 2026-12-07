"""Literature extraction agent skeleton."""

from app.ai.providers.base import (
    AIProvider,
    EvidenceContextItem,
    StructuredResearchRequest,
    StructuredResearchResponse,
)


class LiteratureExtractionAgent:
    """Extracts structured construct/experimental claims while preserving source excerpts."""

    def __init__(self, provider: AIProvider) -> None:
        self.provider = provider

    async def extract_claims(
        self, publication_id: str, excerpt: str
    ) -> StructuredResearchResponse:
        request = StructuredResearchRequest(
            task="literature_claim_extraction",
            question="Extract experimental construct and outcome claims with source provenance.",
            evidence_context=[
                EvidenceContextItem(
                    evidence_id=f"pub:{publication_id}",
                    publication_id=publication_id,
                    excerpt=excerpt,
                )
            ],
            output_schema_name="literature_extraction_result",
        )
        return await self.provider.synthesize(request)
