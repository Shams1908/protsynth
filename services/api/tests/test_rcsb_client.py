"""Unit tests for the RCSB coordinate client.

All external HTTP is mocked with ``httpx.MockTransport`` — no live network call
is ever performed.
"""

from __future__ import annotations

import httpx
import pytest

from app.core.exceptions import (
    ExternalIntegrationError,
    InvalidStructureDataError,
    UpstreamTimeoutError,
)
from app.integrations.rcsb.client import RcsbPdbClient

VALID_PDB = (
    "ATOM      1  CA  ALA A   1      11.104  13.207   2.100  1.00 20.00           C\n"
    "END\n"
)


def make_client(handler: httpx.MockTransport) -> RcsbPdbClient:
    return RcsbPdbClient(transport=handler)


@pytest.mark.asyncio
async def test_fetch_coordinates_success_preserves_provenance() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://files.rcsb.org/download/4HHB.pdb"
        return httpx.Response(200, text=VALID_PDB)

    payload = await make_client(httpx.MockTransport(handler)).fetch_coordinates("4hhb")

    assert payload is not None
    assert payload.pdb_id == "4HHB"
    assert payload.format == "pdb"
    assert payload.coordinates == VALID_PDB
    assert payload.source_name == "rcsb"
    assert payload.source_identifier == "4HHB"
    assert payload.source_url == "https://files.rcsb.org/download/4HHB.pdb"
    assert payload.retrieved_at.tzinfo is not None


@pytest.mark.asyncio
async def test_fetch_coordinates_missing_entry_returns_none() -> None:
    client = make_client(httpx.MockTransport(lambda request: httpx.Response(404)))

    assert await client.fetch_coordinates("9ZZZ") is None


@pytest.mark.asyncio
async def test_fetch_coordinates_http_failure_raises_integration_error() -> None:
    client = make_client(httpx.MockTransport(lambda request: httpx.Response(503)))

    with pytest.raises(ExternalIntegrationError):
        await client.fetch_coordinates("4HHB")


@pytest.mark.asyncio
async def test_fetch_coordinates_timeout_raises_timeout_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.TimeoutException("timed out", request=request)

    client = make_client(httpx.MockTransport(handler))

    with pytest.raises(UpstreamTimeoutError):
        await client.fetch_coordinates("4HHB")


@pytest.mark.asyncio
async def test_fetch_coordinates_invalid_data_raises_domain_error() -> None:
    client = make_client(
        httpx.MockTransport(lambda request: httpx.Response(200, text="not a pdb file"))
    )

    with pytest.raises(InvalidStructureDataError):
        await client.fetch_coordinates("4HHB")


@pytest.mark.asyncio
async def test_fetch_coordinates_rejects_malicious_identifier_without_fetching() -> None:
    called = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, text=VALID_PDB)

    client = make_client(httpx.MockTransport(handler))

    with pytest.raises(ValueError):
        await client.fetch_coordinates("../../etc/passwd")

    assert called is False