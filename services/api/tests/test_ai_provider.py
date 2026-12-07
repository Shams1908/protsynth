"""Tests for the Agnes 3.0 Flash AI provider abstraction and Mock provider."""

import pytest

from app.ai.agents.research_agent import ResearchAgent
from app.ai.providers.agnes_provider import AgnesProvider
from app.ai.providers.base import (
    AIProviderError,
    EvidenceContextItem,
    StructuredResearchRequest,
)
from app.ai.providers.mock_provider import MockAIProvider


@pytest.mark.asyncio
async def test_mock_provider_preserves_evidence_citations() -> None:
    agent = ResearchAgent(provider=MockAIProvider())
    result = await agent.answer_with_evidence(
        question="What expression host was reported?",
        evidence_items=[
            EvidenceContextItem(
                evidence_id="ev-001",
                publication_id="pub-001",
                excerpt="Construct was expressed in E. coli BL21(DE3).",
            )
        ],
    )
    assert result.provider == "mock"
    assert result.cited_evidence_ids == ["ev-001"]


@pytest.mark.asyncio
async def test_agnes_provider_requires_env_credentials() -> None:
    provider = AgnesProvider(api_base_url="", api_key="")
    with pytest.raises(AIProviderError, match="AGNES_API_BASE_URL"):
        await provider.synthesize(
            StructuredResearchRequest(task="test", question="Test question")
        )
