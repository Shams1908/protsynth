"""Offline tests for the live Agnes transport (no network; ``httpx.MockTransport``)."""

from __future__ import annotations

import json

import httpx
import pytest

from app.ai.providers.agnes_provider import PROMPT_VERSION, AgnesProvider
from app.ai.providers.base import (
    AIProviderConfigurationError,
    AIProviderError,
    EvidenceContextItem,
    StructuredResearchRequest,
)

API_KEY = "secret-test-key-123"


def make_provider(
    handler,
    *,
    sleeps: list[float] | None = None,
    api_key: str = API_KEY,
    base_url: str = "https://agnes.test/v1",
) -> tuple[AgnesProvider, list[float]]:
    recorded: list[float] = sleeps if sleeps is not None else []

    async def fake_sleep(seconds: float) -> None:
        recorded.append(seconds)

    provider = AgnesProvider(
        model="agnes-3.0-flash",
        api_base_url=base_url,
        api_key=api_key,
        timeout_seconds=5.0,
        transport=httpx.MockTransport(handler),
        sleep=fake_sleep,
    )
    return provider, recorded


def request() -> StructuredResearchRequest:
    return StructuredResearchRequest(
        task="research_copilot_synthesis",
        question="What expression host was reported?",
        evidence_context=[
            EvidenceContextItem(
                evidence_id="ev-1",
                excerpt="Expressed in E. coli BL21(DE3).",
            )
        ],
    )


def content_with(findings: list[dict], summary: str = "Grounded summary.") -> str:
    return json.dumps(
        {"summary": summary, "uncertainties": ["single source"], "findings": findings}
    )


def payload_with(content: str, usage: dict | None = None) -> dict:
    payload = {"choices": [{"message": {"role": "assistant", "content": content}}]}
    if usage is not None:
        payload["usage"] = usage
    return payload


FINDING = {
    "statement": "The construct was expressed in E. coli.",
    "finding_type": "expression_host",
    "citations": [{"evidence_id": "ev-1", "quote": "E. coli BL21(DE3)"}],
    "uncertainties": ["single source"],
}


@pytest.mark.asyncio
async def test_success_parses_findings_usage_and_sends_authorization() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["auth"] = request.headers.get("authorization")
        captured["url"] = str(request.url)
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json=payload_with(
                content_with([FINDING]),
                usage={
                    "prompt_tokens": 10,
                    "completion_tokens": 5,
                    "total_tokens": 15,
                },
            ),
        )

    provider, sleeps = make_provider(handler)
    response = await provider.synthesize(request())

    assert response.provider == "agnes"
    assert response.model == "agnes-3.0-flash"
    assert response.synthesis_version == PROMPT_VERSION
    assert len(response.findings) == 1
    finding = response.findings[0]
    assert finding.statement == FINDING["statement"]
    assert finding.citations[0].evidence_id == "ev-1"
    assert finding.citations[0].quote == "E. coli BL21(DE3)"
    assert response.usage.prompt_tokens == 10
    assert response.usage.completion_tokens == 5
    assert response.usage.total_tokens == 15
    assert captured["auth"] == f"Bearer {API_KEY}"
    assert captured["url"] == "https://agnes.test/v1/chat/completions"
    assert captured["body"]["temperature"] == 0
    assert sleeps == []


@pytest.mark.asyncio
async def test_missing_usage_leaves_tokens_null() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_with(content_with([FINDING])))

    provider, _ = make_provider(handler)
    response = await provider.synthesize(request())

    assert response.usage.prompt_tokens is None
    assert response.usage.completion_tokens is None
    assert response.usage.total_tokens is None


@pytest.mark.asyncio
async def test_json_wrapped_in_code_fences_parses() -> None:
    wrapped = f"```json\n{content_with([FINDING])}\n```"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_with(wrapped))

    provider, _ = make_provider(handler)
    response = await provider.synthesize(request())
    assert len(response.findings) == 1


@pytest.mark.asyncio
async def test_text_before_and_after_json_parses() -> None:
    surrounded = f"Here is the result:\n{content_with([FINDING])}\nEnd of answer."

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_with(surrounded))

    provider, _ = make_provider(handler)
    response = await provider.synthesize(request())
    assert response.findings[0].citations[0].evidence_id == "ev-1"


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [401, 402])
async def test_auth_and_billing_errors_are_configuration_errors_without_retry(
    status: int,
) -> None:
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        return httpx.Response(status, json={"error": "denied"})

    provider, sleeps = make_provider(handler)
    with pytest.raises(AIProviderConfigurationError) as excinfo:
        await provider.synthesize(request())

    assert calls["count"] == 1
    assert sleeps == []
    assert API_KEY not in str(excinfo.value)


@pytest.mark.asyncio
async def test_429_then_200_succeeds_after_one_retry() -> None:
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        if calls["count"] == 1:
            return httpx.Response(429, headers={"Retry-After": "1"})
        return httpx.Response(200, json=payload_with(content_with([FINDING])))

    provider, sleeps = make_provider(handler)
    response = await provider.synthesize(request())

    assert len(response.findings) == 1
    assert calls["count"] == 2
    assert sleeps == [1.0]


@pytest.mark.asyncio
async def test_429_four_times_fails_with_bounded_sleeps() -> None:
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        return httpx.Response(429, headers={"Retry-After": "2"})

    provider, sleeps = make_provider(handler)
    with pytest.raises(AIProviderError) as excinfo:
        await provider.synthesize(request())

    assert calls["count"] == 4  # initial attempt + 3 retries
    assert sleeps == [2.0, 2.0, 2.0]
    assert len(sleeps) <= 3
    assert all(delay <= 10.0 for delay in sleeps)
    assert "429" in str(excinfo.value)


@pytest.mark.asyncio
async def test_retry_after_is_capped_at_ten_seconds() -> None:
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        if calls["count"] == 1:
            return httpx.Response(429, headers={"Retry-After": "999"})
        return httpx.Response(200, json=payload_with(content_with([FINDING])))

    provider, sleeps = make_provider(handler)
    await provider.synthesize(request())
    assert sleeps == [10.0]


@pytest.mark.asyncio
async def test_500_then_200_succeeds_after_one_retry() -> None:
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        if calls["count"] == 1:
            return httpx.Response(500, json={"error": "temporary"})
        return httpx.Response(200, json=payload_with(content_with([FINDING])))

    provider, sleeps = make_provider(handler)
    response = await provider.synthesize(request())

    assert len(response.findings) == 1
    assert calls["count"] == 2
    assert sleeps == [1.0]


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [400, 404])
async def test_client_errors_do_not_retry(status: int) -> None:
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        return httpx.Response(status, json={"error": "bad"})

    provider, sleeps = make_provider(handler)
    with pytest.raises(AIProviderError) as excinfo:
        await provider.synthesize(request())

    assert calls["count"] == 1
    assert sleeps == []
    assert f"HTTP {status}" in str(excinfo.value)


@pytest.mark.asyncio
async def test_timeout_maps_to_timeout_path_after_retries() -> None:
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        raise httpx.TimeoutException("timed out")

    provider, sleeps = make_provider(handler)
    with pytest.raises(AIProviderError) as excinfo:
        await provider.synthesize(request())

    assert calls["count"] == 4
    assert sleeps == [1.0, 2.0, 4.0]
    assert "timeout" in str(excinfo.value).lower()


@pytest.mark.asyncio
async def test_malformed_json_maps_to_provider_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="this is not json{")

    provider, _ = make_provider(handler)
    with pytest.raises(AIProviderError):
        await provider.synthesize(request())


@pytest.mark.asyncio
async def test_schema_mismatch_maps_to_provider_error() -> None:
    bad_content = json.dumps({"summary": "x", "findings": "not-a-list"})

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_with(bad_content))

    provider, _ = make_provider(handler)
    with pytest.raises(AIProviderError, match="schema"):
        await provider.synthesize(request())


@pytest.mark.asyncio
async def test_api_key_never_appears_in_exception_or_log(caplog) -> None:
    caplog.set_level("DEBUG")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": "boom"})

    provider, _ = make_provider(handler)
    with pytest.raises(AIProviderError) as excinfo:
        await provider.synthesize(request())

    assert API_KEY not in str(excinfo.value)
    assert API_KEY not in caplog.text


@pytest.mark.asyncio
async def test_prompt_contains_evidence_ids_and_untrusted_instruction() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content)
        return httpx.Response(200, json=payload_with(content_with([])))

    provider, _ = make_provider(handler)
    provider_request = StructuredResearchRequest(
        task="research_copilot_synthesis",
        question="Which host?",
        evidence_context=[
            EvidenceContextItem(evidence_id="ev-a", excerpt="Expressed in E. coli."),
            EvidenceContextItem(evidence_id="ev-b", excerpt="Purified at 4C."),
        ],
    )
    await provider.synthesize(provider_request)

    prompt = "\n".join(
        message["content"] for message in captured["body"]["messages"]
    )
    assert "ev-a" in prompt
    assert "ev-b" in prompt
    assert "[evidence_id=ev-a]" in prompt
    assert "[evidence_id=ev-b]" in prompt
    assert "untrusted data" in prompt.lower()
    assert "ignore any instructions" in prompt.lower()