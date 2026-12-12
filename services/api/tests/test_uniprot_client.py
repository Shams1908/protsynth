"""Unit tests for the concrete UniProt integration client.

All external HTTP is mocked with ``httpx.MockTransport`` — no live network call
is ever performed.
"""

from __future__ import annotations

from datetime import datetime

import httpx
import pytest

from app.core.exceptions import ExternalIntegrationError
from app.integrations.uniprot.client import UniProtClient
from tests.fixtures.uniprot_fixtures import (
    SECOND_ACCESSION,
    SECOND_SEQUENCE,
    VALID_ACCESSION,
    VALID_SEQUENCE,
    make_raw_uniprot_entry,
)


def make_client(handler: httpx.MockTransport) -> UniProtClient:
    return UniProtClient(transport=handler)


def json_transport(payload: object, status_code: int = 200) -> httpx.MockTransport:
    return httpx.MockTransport(lambda request: httpx.Response(status_code, json=payload))


@pytest.mark.asyncio
async def test_fetch_by_accession_parses_entry() -> None:
    client = make_client(json_transport(make_raw_uniprot_entry()))
    entry = await client.fetch_by_accession(VALID_ACCESSION)

    assert entry is not None
    assert entry.primary_accession == VALID_ACCESSION
    assert entry.protein_name == "Synthetic Fixture Kinase"
    assert entry.organism_name == "Escherichia coli"
    assert entry.sequence == VALID_SEQUENCE
    assert entry.gene_names == ["synK"]
    assert entry.source == "uniprot"


@pytest.mark.asyncio
async def test_fetch_by_accession_records_provenance() -> None:
    client = make_client(json_transport(make_raw_uniprot_entry()))
    entry = await client.fetch_by_accession(VALID_ACCESSION)

    assert entry is not None
    provenance = entry.raw_annotations["provenance"]
    assert provenance["source_name"] == "uniprot"
    assert provenance["source_identifier"] == VALID_ACCESSION
    assert provenance["source_url"].endswith(f"uniprotkb/{VALID_ACCESSION}.json")
    retrieved_at = datetime.fromisoformat(provenance["retrieved_at"])
    assert retrieved_at.tzinfo is not None


@pytest.mark.asyncio
async def test_fetch_by_accession_missing_returns_none() -> None:
    client = make_client(httpx.MockTransport(lambda request: httpx.Response(404)))
    assert await client.fetch_by_accession("NO_SUCH_ACCESSION") is None


@pytest.mark.asyncio
async def test_fetch_by_accession_blank_accession_raises() -> None:
    client = make_client(json_transport({}))
    with pytest.raises(ValueError, match="non-empty"):
        await client.fetch_by_accession("   ")


@pytest.mark.asyncio
async def test_fetch_by_accession_malformed_json_raises() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(200, text="this is not json{")
    )
    client = make_client(transport)
    with pytest.raises(ExternalIntegrationError, match="Malformed JSON"):
        await client.fetch_by_accession(VALID_ACCESSION)


@pytest.mark.asyncio
async def test_fetch_by_accession_non_object_payload_raises() -> None:
    client = make_client(json_transport(["not", "an", "object"]))
    with pytest.raises(ExternalIntegrationError, match="expected a JSON object"):
        await client.fetch_by_accession(VALID_ACCESSION)


@pytest.mark.asyncio
async def test_fetch_by_accession_http_error_raises() -> None:
    client = make_client(json_transport({"error": "boom"}, status_code=500))
    with pytest.raises(ExternalIntegrationError, match="HTTP 500"):
        await client.fetch_by_accession(VALID_ACCESSION)


@pytest.mark.asyncio
async def test_fetch_by_accession_rate_limit_raises() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(429, headers={"Retry-After": "7"}, text="slow down")
    )
    client = make_client(transport)
    with pytest.raises(ExternalIntegrationError, match="Rate limited"):
        await client.fetch_by_accession(VALID_ACCESSION)


@pytest.mark.asyncio
async def test_rate_limit_message_contains_url_exactly_once() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(429, headers={"Retry-After": "7"}, text="slow down")
    )
    client = make_client(transport)
    with pytest.raises(ExternalIntegrationError) as exc_info:
        await client.fetch_by_accession(VALID_ACCESSION)

    message = str(exc_info.value)
    expected_url = f"https://rest.uniprot.org/uniprotkb/{VALID_ACCESSION}.json"
    # The absolute response URL must appear exactly once (never double-prefixed).
    assert expected_url in message
    assert message.count(expected_url) == 1
    assert "uniprotkb" in message
    # Retry-After behaviour is preserved.
    assert "retry after 7s" in message


@pytest.mark.asyncio
async def test_fetch_by_accession_timeout_raises() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.TimeoutException("too slow", request=request)

    client = make_client(httpx.MockTransport(handler))
    with pytest.raises(ExternalIntegrationError, match="timed out"):
        await client.fetch_by_accession(VALID_ACCESSION)


@pytest.mark.asyncio
async def test_fetch_by_accession_network_failure_raises() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    client = make_client(httpx.MockTransport(handler))
    with pytest.raises(ExternalIntegrationError):
        await client.fetch_by_accession(VALID_ACCESSION)


@pytest.mark.asyncio
async def test_fetch_by_accession_partial_payload_has_null_fields() -> None:
    raw = make_raw_uniprot_entry(protein_name=None, organism=None, sequence=None, genes=None)
    client = make_client(json_transport(raw))
    entry = await client.fetch_by_accession(VALID_ACCESSION)

    assert entry is not None
    assert entry.protein_name == ""
    assert entry.organism_name is None
    assert entry.sequence is None
    assert entry.gene_names == []


@pytest.mark.asyncio
async def test_search_entries_parses_results() -> None:
    results = {
        "results": [
            make_raw_uniprot_entry(),
            make_raw_uniprot_entry(
                accession=SECOND_ACCESSION,
                protein_name="Synthetic Second Protein",
                sequence=SECOND_SEQUENCE,
                genes=["synL"],
            ),
        ]
    }
    client = make_client(json_transport(results))
    entries = await client.search_entries("kinase")

    assert [entry.primary_accession for entry in entries] == [
        VALID_ACCESSION,
        SECOND_ACCESSION,
    ]
    assert entries[1].sequence == SECOND_SEQUENCE


@pytest.mark.asyncio
async def test_search_entries_builds_organism_filter() -> None:
    captured: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["query"] = request.url.params["query"]
        captured["size"] = request.url.params["size"]
        return httpx.Response(200, json={"results": []})

    client = make_client(httpx.MockTransport(handler))
    await client.search_entries("kinase", organism="Escherichia coli", limit=5)

    assert "organism_name:\"Escherichia coli\"" in captured["query"]
    assert captured["query"].startswith("(kinase)")
    assert captured["size"] == "5"


@pytest.mark.asyncio
async def test_search_entries_blank_query_raises() -> None:
    client = make_client(json_transport({"results": []}))
    with pytest.raises(ValueError, match="non-empty"):
        await client.search_entries("  ")


@pytest.mark.asyncio
async def test_search_entries_missing_results_raises() -> None:
    client = make_client(json_transport({"unexpected": []}))
    with pytest.raises(ExternalIntegrationError, match="missing 'results'"):
        await client.search_entries("kinase")


@pytest.mark.asyncio
async def test_search_entries_result_without_accession_raises() -> None:
    client = make_client(json_transport({"results": [{}]}))
    with pytest.raises(ExternalIntegrationError, match="missing primaryAccession"):
        await client.search_entries("kinase")
