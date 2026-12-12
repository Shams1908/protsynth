"""Optional live Agnes smoke test.

Skipped unless ``AGNES_API_KEY`` is set, so it never runs in CI. Run explicitly
with a configured key to verify the real transport:

    AGNES_API_KEY=... AGNES_API_BASE_URL=https://apihub.agnes-ai.com/v1 \
        python -m pytest tests/test_agnes_live.py -m live
"""

from __future__ import annotations

import os

import pytest

from app.ai.providers.agnes_provider import AgnesProvider
from app.ai.providers.base import EvidenceContextItem, StructuredResearchRequest
from app.core.config import get_settings

pytestmark = pytest.mark.live


@pytest.mark.skipif(
    not os.getenv("AGNES_API_KEY"),
    reason="AGNES_API_KEY not set; live Agnes smoke test skipped",
)
@pytest.mark.asyncio
async def test_live_agnes_returns_a_parsed_response() -> None:
    settings = get_settings()
    if not settings.agnes_api_base_url:
        pytest.skip("AGNES_API_BASE_URL not set")

    provider = AgnesProvider(
        model=settings.agnes_model,
        api_base_url=settings.agnes_api_base_url,
        api_key=settings.agnes_api_key,
        timeout_seconds=settings.agnes_timeout_seconds,
    )
    request = StructuredResearchRequest(
        task="research_copilot_synthesis",
        question="What expression host was reported?",
        evidence_context=[
            EvidenceContextItem(
                evidence_id="ev-live-1",
                excerpt="The construct was expressed in E. coli BL21(DE3).",
            )
        ],
    )

    response = await provider.synthesize(request)

    assert response.provider == "agnes"
    assert response.summary is not None
    assert isinstance(response.findings, list)