"""Tests for initial versioned API endpoints and domain persistence."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.protein import Protein


def test_list_proteins_empty(client: TestClient) -> None:
    response = client.get("/api/v1/proteins")
    assert response.status_code == 200
    body = response.json()
    assert body["items"] == []
    assert body["total"] == 0


def test_get_protein_by_id(client: TestClient, db_session: Session) -> None:
    protein = Protein(
        accession="TEST_ACC_001",
        name="Synthetic Test Target",
        organism="Escherichia coli",
        sequence="MKTAYIAKQRQISFVKSHFSRQ",
        sequence_length=22,
        gene_names=["testA"],
        annotations={"note": "test fixture"},
        source="test_fixture",
    )
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)

    response = client.get(f"/api/v1/proteins/{protein.id}")
    assert response.status_code == 200
    body = response.json()
    assert body["accession"] == "TEST_ACC_001"
    assert body["sequence_length"] == 22


def test_search_proteins_returns_501_not_implemented(client: TestClient) -> None:
    response = client.post("/api/v1/proteins/search", json={"query": "P04637"})
    assert response.status_code == 501
    body = response.json()
    assert body["error"]["code"] == "NOT_IMPLEMENTED"


def test_missing_entities_return_404(client: TestClient) -> None:
    for path in (
        "/api/v1/proteins/nonexistent-id",
        "/api/v1/constructs/nonexistent-id",
        "/api/v1/structures/nonexistent-id",
        "/api/v1/evidence/nonexistent-id",
    ):
        response = client.get(path)
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"
