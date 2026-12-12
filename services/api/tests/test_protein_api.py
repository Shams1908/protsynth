"""API integration tests for the protein endpoints.

External access is replaced with deterministic in-process pipeline doubles; no
live network request is ever performed.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_protein_ingestion_pipeline
from app.core.exceptions import ExternalIntegrationError
from app.main import create_app
from app.models.protein import Protein
from app.models.source_snapshot import SourceSnapshot
from app.pipelines.normalization.protein_normalizer import NormalizedProteinRecord
from app.repositories.source_snapshot_repository import SourceSnapshotRepository
from app.utils.sequence import sequence_checksum
from tests.fixtures.uniprot_fixtures import VALID_ACCESSION, VALID_SEQUENCE

FIXED_RETRIEVED_AT = datetime(2026, 4, 5, 6, 7, 8, tzinfo=UTC)


# ---------------------------------------------------------------------------
# Doubles and helpers
# ---------------------------------------------------------------------------
class RecordingPipeline:
    """Deterministic pipeline double recording calls (no network)."""

    def __init__(
        self,
        *,
        accession_records: list[NormalizedProteinRecord | None] | None = None,
        search_records: list[NormalizedProteinRecord] | None = None,
        error: Exception | None = None,
    ) -> None:
        self._accession_records = list(accession_records or [])
        self._search_records = list(search_records or [])
        self._error = error
        self.accession_calls: list[str] = []
        self.search_calls: list[tuple[str, str | None, int]] = []

    async def ingest_accession(self, accession: str) -> NormalizedProteinRecord | None:
        self.accession_calls.append(accession)
        if self._error is not None:
            raise self._error
        if self._accession_records:
            return self._accession_records.pop(0)
        return None

    async def ingest_search(
        self, query: str, organism: str | None = None, limit: int = 20
    ) -> list[NormalizedProteinRecord]:
        self.search_calls.append((query, organism, limit))
        if self._error is not None:
            raise self._error
        return list(self._search_records)


def build_client(
    db_session: Session,
    pipeline: object | None = None,
    *,
    raise_server_exceptions: bool = True,
) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db_session] = lambda: db_session
    if pipeline is not None:
        app.dependency_overrides[get_protein_ingestion_pipeline] = lambda: pipeline
    return TestClient(app, raise_server_exceptions=raise_server_exceptions)


def make_record(
    accession: str = VALID_ACCESSION,
    *,
    name: str = "Synthetic Fixture Kinase",
    organism: str | None = "Escherichia coli",
    sequence: str | None = VALID_SEQUENCE,
    source: str = "uniprot",
) -> NormalizedProteinRecord:
    annotations: dict[str, Any] = {
        "provenance": {
            "source_name": source,
            "source_identifier": accession,
            "source_url": f"https://example.invalid/{accession}",
            "retrieved_at": FIXED_RETRIEVED_AT.isoformat(),
        }
    }
    return NormalizedProteinRecord(
        accession=accession,
        name=name,
        organism=organism,
        sequence=sequence,
        sequence_length=len(sequence) if sequence else None,
        gene_names=["g1"],
        annotations=annotations,
        source=source,
        sequence_checksum=sequence_checksum(sequence) if sequence else None,
    )


def seed_protein(
    db_session: Session,
    accession: str = "SEED_0001",
    *,
    name: str = "Seed Protein",
    organism: str | None = "Escherichia coli",
    sequence: str = "MKTAYIAKQR",
) -> Protein:
    protein = Protein(
        accession=accession,
        name=name,
        organism=organism,
        sequence=sequence,
        sequence_length=len(sequence),
        gene_names=["seed"],
        annotations={},
        source="test_fixture",
        sequence_checksum=sequence_checksum(sequence),
    )
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)
    return protein


def count(session: Session, model: type[Any]) -> int:
    return int(session.scalar(select(func.count()).select_from(model)) or 0)


# ---------------------------------------------------------------------------
# Listing
# ---------------------------------------------------------------------------
def test_list_proteins_empty(client: TestClient) -> None:
    response = client.get("/api/v1/proteins")
    assert response.status_code == 200
    body = response.json()
    assert body == {"items": [], "total": 0, "limit": 20, "offset": 0}


def test_list_proteins_pagination_and_order(client: TestClient, db_session: Session) -> None:
    for index in range(3):
        seed_protein(db_session, accession=f"SEED_{index:04d}", name=f"Protein {index}")

    first = client.get("/api/v1/proteins?limit=2&offset=0")
    assert first.status_code == 200
    body = first.json()
    assert body["total"] == 3
    assert body["limit"] == 2
    assert len(body["items"]) == 2

    second = client.get("/api/v1/proteins?limit=2&offset=2").json()
    assert len(second["items"]) == 1

    # Pages are disjoint and cover every record exactly once.
    ids = [item["id"] for item in body["items"]] + [item["id"] for item in second["items"]]
    assert len(set(ids)) == 3

    # Deterministic across repeated identical queries.
    assert client.get("/api/v1/proteins?limit=2&offset=0").json() == body


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "offset=-1"])
def test_list_proteins_invalid_pagination(client: TestClient, query: str) -> None:
    response = client.get(f"/api/v1/proteins?{query}")
    assert response.status_code == 422


def test_list_proteins_does_not_call_external(db_session: Session) -> None:
    pipeline = RecordingPipeline(error=RuntimeError("must never be called"))
    with build_client(db_session, pipeline) as client:
        seed_protein(db_session)
        response = client.get("/api/v1/proteins")
    assert response.status_code == 200
    assert pipeline.accession_calls == []
    assert pipeline.search_calls == []


# ---------------------------------------------------------------------------
# Retrieval by ID
# ---------------------------------------------------------------------------
def test_get_protein_existing(client: TestClient, db_session: Session) -> None:
    protein = seed_protein(db_session, accession="GET_0001", name="Fetchable Protein")
    response = client.get(f"/api/v1/proteins/{protein.id}")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == protein.id
    assert body["accession"] == "GET_0001"
    assert body["name"] == "Fetchable Protein"
    assert body["sequence_checksum"] == sequence_checksum("MKTAYIAKQR")
    assert body["sequence_length"] == 10


def test_get_protein_missing_returns_404(client: TestClient) -> None:
    response = client.get("/api/v1/proteins/does-not-exist")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_get_protein_does_not_call_external(db_session: Session) -> None:
    pipeline = RecordingPipeline(error=RuntimeError("must never be called"))
    with build_client(db_session, pipeline) as client:
        protein = seed_protein(db_session)
        response = client.get(f"/api/v1/proteins/{protein.id}")
    assert response.status_code == 200
    assert pipeline.accession_calls == []


# ---------------------------------------------------------------------------
# Search (read-only, non-persisting)
# ---------------------------------------------------------------------------
def test_search_returns_persisted_matches(db_session: Session) -> None:
    pipeline = RecordingPipeline(error=RuntimeError("external must not be called"))
    with build_client(db_session, pipeline) as client:
        seed_protein(db_session, accession="KINASE_1", name="Kinase One")
        seed_protein(db_session, accession="KINASE_2", name="Kinase Two")
        response = client.post("/api/v1/proteins/search", json={"query": "Kinase"})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert {item["accession"] for item in body["items"]} == {"KINASE_1", "KINASE_2"}
    assert body["external_candidates"] == []
    # Local matches short-circuit the external index.
    assert pipeline.search_calls == []


def test_search_returns_external_candidates_without_persisting(db_session: Session) -> None:
    pipeline = RecordingPipeline(search_records=[make_record(accession="EXT_0001")])
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/search", json={"query": "new protein"})

    assert response.status_code == 200
    body = response.json()
    assert body["items"] == []
    assert body["total"] == 0
    assert len(body["external_candidates"]) == 1
    candidate = body["external_candidates"][0]
    assert candidate["accession"] == "EXT_0001"
    assert candidate["source"] == "uniprot"
    # No internal identifier is fabricated for an external candidate.
    assert "id" not in candidate

    # Search must not persist returned external results.
    assert count(db_session, Protein) == 0
    assert count(db_session, SourceSnapshot) == 0
    assert pipeline.accession_calls == []


def test_search_empty_results(db_session: Session) -> None:
    pipeline = RecordingPipeline(search_records=[])
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/search", json={"query": "nothing"})
    assert response.status_code == 200
    body = response.json()
    assert body["items"] == []
    assert body["external_candidates"] == []
    assert pipeline.search_calls == [("nothing", None, 20)]


def test_search_invalid_request(client: TestClient) -> None:
    assert client.post("/api/v1/proteins/search", json={}).status_code == 422
    assert client.post("/api/v1/proteins/search", json={"query": ""}).status_code == 422
    assert (
        client.post("/api/v1/proteins/search", json={"query": "x", "limit": 0}).status_code == 422
    )


def test_search_external_failure_is_mapped(db_session: Session) -> None:
    pipeline = RecordingPipeline(error=ExternalIntegrationError("uniprot", "boom"))
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/search", json={"query": "unmatched"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "EXTERNAL_INTEGRATION_ERROR"


def test_search_external_rate_limit_is_mapped(db_session: Session) -> None:
    pipeline = RecordingPipeline(
        error=ExternalIntegrationError(
            "uniprot", "Rate limited (HTTP 429): https://rest.uniprot.org/x; retry after 7s"
        )
    )
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/search", json={"query": "unmatched"})
    # Documented gateway behaviour for upstream rate limiting.
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "EXTERNAL_INTEGRATION_ERROR"


# ---------------------------------------------------------------------------
# Accession-specific ingestion
# ---------------------------------------------------------------------------
def test_ingest_new_accession_creates_protein(db_session: Session) -> None:
    pipeline = RecordingPipeline(accession_records=[make_record()])
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION})

    assert response.status_code == 200
    body = response.json()
    assert body["accession"] == VALID_ACCESSION
    assert body["status"] == "created"
    assert body["snapshot_created"] is True
    assert body["protein_id"]

    assert count(db_session, Protein) == 1
    assert count(db_session, SourceSnapshot) == 1
    assert pipeline.accession_calls == [VALID_ACCESSION]


def test_ingest_existing_unchanged_accession(db_session: Session) -> None:
    pipeline = RecordingPipeline(accession_records=[make_record(), make_record()])
    with build_client(db_session, pipeline) as client:
        first = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION}).json()
        second = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION}).json()

    assert first["status"] == "created"
    assert second["status"] == "unchanged"
    assert second["snapshot_created"] is False
    assert first["protein_id"] == second["protein_id"]
    assert count(db_session, Protein) == 1
    assert count(db_session, SourceSnapshot) == 1


def test_ingest_changed_accession_updates(db_session: Session) -> None:
    pipeline = RecordingPipeline(
        accession_records=[make_record(), make_record(sequence="MSTNPKPQRK")]
    )
    with build_client(db_session, pipeline) as client:
        first = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION}).json()
        second = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION}).json()

    assert first["status"] == "created"
    assert second["status"] == "updated"
    assert second["snapshot_created"] is True
    assert second["protein_id"] == first["protein_id"]

    protein = db_session.get(Protein, first["protein_id"])
    assert protein is not None
    db_session.refresh(protein)
    assert protein.sequence == "MSTNPKPQRK"
    assert protein.sequence_checksum == sequence_checksum("MSTNPKPQRK")
    assert count(db_session, SourceSnapshot) == 2


def test_ingest_missing_record_returns_404(db_session: Session) -> None:
    pipeline = RecordingPipeline(accession_records=[None])
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/ingest", json={"accession": "MISSING_0001"})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "PROTEIN_NOT_FOUND"
    assert count(db_session, Protein) == 0


def test_ingest_invalid_accession_returns_422(db_session: Session) -> None:
    pipeline = RecordingPipeline(accession_records=[make_record()])
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/ingest", json={"accession": "bad accession"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_ACCESSION"
    assert pipeline.accession_calls == []


def test_ingest_blank_accession_is_rejected_at_boundary(client: TestClient) -> None:
    response = client.post("/api/v1/proteins/ingest", json={"accession": ""})
    assert response.status_code == 422


def test_ingest_external_failure_is_mapped(db_session: Session) -> None:
    pipeline = RecordingPipeline(
        error=ExternalIntegrationError("uniprot", "upstream unavailable")
    )
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION})
    assert response.status_code == 502
    body = response.json()
    assert body["error"]["code"] == "EXTERNAL_INTEGRATION_ERROR"
    assert "Traceback" not in response.text
    assert count(db_session, Protein) == 0


def test_ingest_normalization_failure_is_mapped(db_session: Session) -> None:
    pipeline = RecordingPipeline(error=ValueError("Invalid amino acid symbol(s): '1'"))
    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "PROTEIN_NORMALIZATION_ERROR"
    assert count(db_session, Protein) == 0


def test_ingest_persistence_failure_rolls_back_and_is_mapped(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    pipeline = RecordingPipeline(accession_records=[make_record()])

    def failing_create(*args: Any, **kwargs: Any) -> Any:
        raise OperationalError("INSERT INTO source_snapshots", {}, Exception("db down"))

    monkeypatch.setattr(SourceSnapshotRepository, "create", failing_create)

    with build_client(db_session, pipeline) as client:
        response = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION})

    assert response.status_code == 500
    body = response.json()
    assert body["error"]["code"] == "INGESTION_PERSISTENCE_ERROR"
    # No raw database detail leaks to the client.
    assert "INSERT INTO" not in response.text
    assert "db down" not in response.text
    # Whole unit of work rolled back: no partial protein, no orphaned snapshot.
    assert count(db_session, Protein) == 0
    assert count(db_session, SourceSnapshot) == 0


def test_ingest_unexpected_failure_does_not_leak(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    pipeline = RecordingPipeline(accession_records=[make_record()])

    def failing_create(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("secret internal detail")

    monkeypatch.setattr(SourceSnapshotRepository, "create", failing_create)

    with build_client(db_session, pipeline, raise_server_exceptions=False) as client:
        response = client.post("/api/v1/proteins/ingest", json={"accession": VALID_ACCESSION})

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_SERVER_ERROR"
    assert "secret internal detail" not in response.text
    assert count(db_session, Protein) == 0
