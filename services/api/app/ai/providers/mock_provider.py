"""Deterministic mock AI provider for local development and automated tests."""

from app.ai.providers.base import (
    AIProvider,
    EvidenceCitation,
    StructuredFinding,
    StructuredResearchRequest,
    StructuredResearchResponse,
    UsageMetadata,
)

_MOCK_DISCLAIMER = "Mock provider output; replace with live Agnes provider in production."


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
                findings=[],
                usage=UsageMetadata(prompt_tokens=0, completion_tokens=0, total_tokens=0),
                research_question=request.question,
                limitations=[_MOCK_DISCLAIMER],
                synthesis_version="mock-1",
            )

        # One finding per supplied evidence item. The quote is the supplied
        # excerpt verbatim, so the mock can never invent a quote or cite an
        # evidence ID that was not in the request context.
        findings = [
            StructuredFinding(
                statement=(
                    f"Evidence item '{item.evidence_id}' was supplied for this question "
                    "and has not been scientifically assessed."
                ),
                finding_type="supplied_evidence",
                citations=[EvidenceCitation(evidence_id=item.evidence_id, quote=item.excerpt)],
                uncertainties=[
                    "Mock provider: no scientific conclusion is drawn from supplied evidence."
                ],
                support_status="unassessed",
            )
            for item in request.evidence_context
        ]

        return StructuredResearchResponse(
            provider="mock",
            model=self.model,
            summary=(
                f"[MOCK PROVIDER] Synthesized {len(cited_ids)} supplied evidence item(s) "
                f"for task '{request.task}'."
            ),
            cited_evidence_ids=cited_ids,
            uncertainties=[_MOCK_DISCLAIMER],
            findings=findings,
            usage=UsageMetadata(prompt_tokens=0, completion_tokens=0, total_tokens=0),
            research_question=request.question,
            limitations=[_MOCK_DISCLAIMER],
            synthesis_version="mock-1",
        )
