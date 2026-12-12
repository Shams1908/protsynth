"""Offline API and service tests for LIT-1 Literature Discovery."""

from collections.abc import Generator
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_europe_pmc_client
from app.integrations.europe_pmc.client import EuropePmcClient
from app.main import create_app
from app.models.evidence import Evidence
from app.models.protein import Protein
from app.models.protein_publication import ProteinPublication
from app.models.publication import Publication
from app.models.source_snapshot import SourceSnapshot


def _make_protein(db: Session, accession: str = "P04637") -> Protein:
    protein = Protein(
        accession=accession,
        name="Cellular tumor antigen p53",
        organism="Homo sapiens",
        sequence="MEEPQSDPSV",
        sequence_length=10,
        gene_names=["TP53"],
        annotations={},
        source="uniprot",
    )
    db.add(protein)
    db.commit()
    db.refresh(protein)
    return protein


def _build_test_client(
    db_session: Session, handler: Any, raise_server_exceptions: bool = True
) -> Generator[TestClient, None, None]:
    app = create_app()

    def override_db() -> Generator[Session, None, None]:
        yield db_session

    def override_epmc() -> EuropePmcClient:
        return EuropePmcClient(transport=httpx.MockTransport(handler))

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_europe_pmc_client] = override_epmc
    with TestClient(app, raise_server_exceptions=raise_server_exceptions) as client:
        yield client


def test_literature_search_persists_candidates_snapshot_and_preserves_provenance(
    db_session: Session,
) -> None:
    protein = _make_protein(db_session)
    captured_queries: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_queries.append(request.url.params["query"])
        return httpx.Response(
            200,
            json={
                "hitCount": 2,
                "nextCursorMark": "CURSOR_NEXT_1",
                "resultList": {
                    "result": [
                        {
                            "id": "1001",
                            "source": "MED",
                            "title": "TP53 expression study",
                            "doi": "10.1000/shared",
                            "abstractText": "Expressed in E. coli.",
                        },
                        # Duplicate external_id in same response -> deduplicated
                        {
                            "id": "1001",
                            "source": "MED",
                            "title": "TP53 expression study",
                            "doi": "10.1000/shared",
                        },
                        # Different external_id with same DOI -> NOT merged
                        {
                            "id": "PPR1001",
                            "source": "PPR",
                            "title": "TP53 expression preprint",
                            "doi": "10.1000/shared",
                        },
                    ]
                },
            },
        )

    for client in _build_test_client(db_session, handler):
        resp = client.post(
            "/api/v1/literature/search",
            json={
                "protein_id": protein.id,
                "additional_terms": ["expression", "purification"],
                "page_size": 10,
                "cursor_mark": "*",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["candidate_status"] == "candidate_publication"
        assert body["next_cursor_mark"] == "CURSOR_NEXT_1"
        assert body["created_publications"] == 2
        assert body["linked_publications"] == 2
        assert len(body["items"]) == 2
        first_snapshot_id = body["source_snapshot_id"]
        first_query = body["query_text"]
        assert "P04637" in captured_queries[0]
        assert "TP53" in captured_queries[0]
        assert "expression" in captured_queries[0]

        # Never creates Evidence rows
        assert db_session.scalar(select(func.count()).select_from(Evidence)) == 0

        # Repeated search with different additional_terms:
        # - creates a new append-only SourceSnapshot
        # - does NOT duplicate Publication or ProteinPublication
        # - preserves first-discovery query_text & source_snapshot_id
        resp2 = client.post(
            "/api/v1/literature/search",
            json={
                "protein_id": protein.id,
                "additional_terms": ["crystallization"],
                "page_size": 10,
                "cursor_mark": "CURSOR_NEXT_1",
            },
        )
        assert resp2.status_code == 200
        body2 = resp2.json()
        assert body2["created_publications"] == 0
        assert body2["linked_publications"] == 0
        assert body2["source_snapshot_id"] != first_snapshot_id
        assert db_session.scalar(select(func.count()).select_from(SourceSnapshot)) == 2
        assert db_session.scalar(select(func.count()).select_from(Publication)) == 2
        assert db_session.scalar(select(func.count()).select_from(ProteinPublication)) == 2

        # List protein publications with pagination & verify first-discovery provenance preserved
        list_resp = client.get(f"/api/v1/proteins/{protein.id}/publications?limit=1&offset=0")
        assert list_resp.status_code == 200
        list_body = list_resp.json()
        assert list_body["total"] == 2
        assert len(list_body["items"]) == 1
        assert list_body["items"][0]["query_text"] == first_query
        assert list_body["items"][0]["source_snapshot_id"] == first_snapshot_id
        assert list_body["items"][0]["candidate_status"] == "candidate_publication"

        # Fetch single publication by ID
        pub_id = body["items"][0]["id"]
        pub_resp = client.get(f"/api/v1/publications/{pub_id}")
        assert pub_resp.status_code == 200
        assert pub_resp.json()["id"] == pub_id


def test_literature_search_empty_results_still_records_snapshot(db_session: Session) -> None:
    protein = _make_protein(db_session, accession="P99999")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"hitCount": 0, "resultList": {"result": []}})

    for client in _build_test_client(db_session, handler):
        resp = client.post("/api/v1/literature/search", json={"protein_id": protein.id})
        assert resp.status_code == 200
        body = resp.json()
        assert body["hit_count"] == 0
        assert body["items"] == []
        assert body["created_publications"] == 0
        assert body["linked_publications"] == 0
        assert db_session.scalar(select(func.count()).select_from(SourceSnapshot)) == 1


def test_literature_invalid_protein_and_missing_publication_return_404(db_session: Session) -> None:
    called = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, json={"hitCount": 0, "resultList": {"result": []}})

    for client in _build_test_client(db_session, handler):
        resp = client.post("/api/v1/literature/search", json={"protein_id": "missing-protein"})
        assert resp.status_code == 404
        assert not called

        list_resp = client.get("/api/v1/proteins/missing-protein/publications")
        assert list_resp.status_code == 404

        pub_resp = client.get("/api/v1/publications/missing-pub")
        assert pub_resp.status_code == 404


def test_literature_search_rolls_back_atomically_on_persistence_error(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    protein = _make_protein(db_session, accession="P88888")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "hitCount": 1,
                "resultList": {
                    "result": [{"id": "555", "source": "MED", "title": "Rollback test"}]
                },
            },
        )

    from app.repositories.publication_repository import PublicationRepository

    def boom(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("simulated DB failure")

    monkeypatch.setattr(PublicationRepository, "link_to_protein", boom)

    for client in _build_test_client(db_session, handler, raise_server_exceptions=False):
        resp = client.post("/api/v1/literature/search", json={"protein_id": protein.id})
        assert resp.status_code == 500
        assert resp.json()["error"]["code"] == "INTERNAL_SERVER_ERROR"
        # Atomic rollback: neither snapshot nor publication persisted
        assert db_session.scalar(select(func.count()).select_from(SourceSnapshot)) == 0
        assert db_session.scalar(select(func.count()).select_from(Publication)) == 0
        assert db_session.scalar(select(func.count()).select_from(ProteinPublication)) == 0
