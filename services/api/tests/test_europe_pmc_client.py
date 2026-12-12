"""Offline unit tests for EuropePmcClient using httpx.MockTransport."""

import httpx
import pytest

from app.core.exceptions import ExternalIntegrationError, UpstreamTimeoutError
from app.integrations.europe_pmc.client import EuropePmcClient


@pytest.mark.asyncio
async def test_europe_pmc_search_parses_articles_and_cursor() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/search")
        assert request.url.params["resultType"] == "core"
        assert request.url.params["format"] == "json"
        assert request.url.params["cursorMark"] == "*"
        return httpx.Response(
            200,
            json={
                "hitCount": 2,
                "nextCursorMark": "AoIIP456",
                "resultList": {
                    "result": [
                        {
                            "id": "12345678",
                            "source": "MED",
                            "title": "Expression of Synthetic Kinase in E. coli",
                            "authorList": {
                                "author": [{"fullName": "Jane Doe"}, {"fullName": "John Smith"}]
                            },
                            "journalInfo": {"journal": {"title": "Protein Science"}},
                            "firstPublicationDate": "2024-05-15",
                            "doi": "10.1000/test.1",
                            "abstractText": "We expressed the catalytic domain.",
                        },
                        {
                            "id": "PPR999",
                            "source": "PPR",
                            "title": "Preprint without abstract or DOI",
                            "pubYear": "2025",
                        },
                    ]
                },
            },
        )

    client = EuropePmcClient(transport=httpx.MockTransport(handler))
    result = await client.search(query="(P04637)", page_size=10, cursor_mark="*")

    assert result.hit_count == 2
    assert result.next_cursor_mark == "AoIIP456"
    assert len(result.articles) == 2

    first = result.articles[0]
    assert first.external_id == "europe_pmc:MED:12345678"
    assert first.authors == ["Jane Doe", "John Smith"]
    assert first.journal == "Protein Science"
    assert str(first.publication_date) == "2024-05-15"
    assert first.doi == "10.1000/test.1"
    assert first.abstract == "We expressed the catalytic domain."
    assert first.source_url == "https://europepmc.org/article/MED/12345678"

    second = result.articles[1]
    assert second.external_id == "europe_pmc:PPR:PPR999"
    assert second.authors == []
    assert second.journal is None
    assert str(second.publication_date) == "2025-01-01"
    assert second.doi is None
    assert second.abstract is None


@pytest.mark.asyncio
async def test_europe_pmc_http_errors_and_timeout() -> None:
    rate_limit_client = EuropePmcClient(
        transport=httpx.MockTransport(
            lambda req: httpx.Response(429, headers={"Retry-After": "30"})
        )
    )
    with pytest.raises(ExternalIntegrationError, match="Rate limited"):
        await rate_limit_client.search(query="P04637")

    server_err_client = EuropePmcClient(
        transport=httpx.MockTransport(lambda req: httpx.Response(503))
    )
    with pytest.raises(ExternalIntegrationError, match="HTTP 503"):
        await server_err_client.search(query="P04637")

    def raise_timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out")

    timeout_client = EuropePmcClient(transport=httpx.MockTransport(raise_timeout))
    with pytest.raises(UpstreamTimeoutError):
        await timeout_client.search(query="P04637")
