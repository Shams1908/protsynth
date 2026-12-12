"""Mock provider grounding tests: no invented quotes, no unsupplied citations."""

import pytest

from app.ai.providers.base import EvidenceContextItem, StructuredResearchRequest
from app.ai.providers.mock_provider import MockAIProvider


@pytest.mark.asyncio
async def test_mock_provider_findings_only_cite_supplied_evidence() -> None:
    provider = MockAIProvider()
    items = [
        EvidenceContextItem(
            evidence_id="ev-1",
            excerpt="AlphaFold predicted a disordered N-terminal region.",
        ),
        EvidenceContextItem(
            evidence_id="ev-2",
            excerpt="The construct was expressed in E. coli BL21(DE3).",
        ),
    ]
    request = StructuredResearchRequest(
        task="research_copilot_synthesis",
        question="What expression host was reported?",
        evidence_context=items,
    )

    response = await provider.synthesize(request)

    supplied = {item.evidence_id: item.excerpt for item in items}
    assert response.findings, "findings should be grounded in supplied evidence"
    for finding in response.findings:
        assert finding.citations, "each mock finding must carry its evidence citation"
        for citation in finding.citations:
            assert citation.evidence_id in supplied
            # The quote is verbatim from the supplied excerpt, never invented.
            assert citation.quote in supplied[citation.evidence_id]


@pytest.mark.asyncio
async def test_mock_provider_returns_no_findings_without_evidence() -> None:
    provider = MockAIProvider()
    request = StructuredResearchRequest(
        task="research_copilot_synthesis",
        question="Is there any evidence?",
    )

    response = await provider.synthesize(request)

    assert response.findings == []
    assert response.cited_evidence_ids == []
