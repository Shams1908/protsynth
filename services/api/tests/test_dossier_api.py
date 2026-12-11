"""API integration tests for the dossier retrieval endpoints."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.repositories.dossier_repository import DossierRepository
from tests.test_new_entities import make_evidence, make_protein


def make_dossier(db_session: Session, protein_id: str, question: str) -> str:
    dossier = DossierRepository(db_session).create(
        protein_id=protein_id, research_question=question
    )
    db_session.commit()
    db_session.refresh(dossier)
    return dossier.id


def test_list_dossiers_empty(client: TestClient) -> None:
    response = client.get("/api/v1/dossiers")
    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "limit": 20, "offset": 0}


def test_list_dossiers_pagination(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session)
    for index in range(3):
        make_dossier(db_session, protein.id, f"Question {index}")

    response = client.get("/api/v1/dossiers?limit=2&offset=0")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert len(body["items"]) == 2
    # Listing never loads evidence links.
    assert "evidence" not in body["items"][0]

    repeat = client.get("/api/v1/dossiers?limit=2&offset=0").json()
    assert repeat == body


def test_list_dossiers_invalid_pagination(client: TestClient) -> None:
    assert client.get("/api/v1/dossiers?limit=0").status_code == 422
    assert client.get("/api/v1/dossiers?offset=-1").status_code == 422


def test_get_dossier_without_evidence(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session)
    dossier_id = make_dossier(db_session, protein.id, "Is the construct expressed?")

    response = client.get(f"/api/v1/dossiers/{dossier_id}")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == dossier_id
    assert body["protein_id"] == protein.id
    assert body["research_question"] == "Is the construct expressed?"
    assert body["status"] == "open"
    assert body["evidence"] == []


def test_get_dossier_with_evidence_links(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session)
    evidence = make_evidence(db_session, protein.id)
    dossier_id = make_dossier(db_session, protein.id, "Evidence-backed question")
    repo = DossierRepository(db_session)
    link = repo.add_evidence(dossier_id, evidence.id)
    db_session.commit()
    db_session.refresh(link)

    response = client.get(f"/api/v1/dossiers/{dossier_id}")
    assert response.status_code == 200
    body = response.json()
    assert len(body["evidence"]) == 1
    entry = body["evidence"][0]
    assert entry["evidence_id"] == evidence.id
    assert entry["dossier_id"] == dossier_id
    assert entry["id"] == link.id


def test_get_dossier_does_not_include_unrelated_evidence(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session)
    linked_evidence = make_evidence(db_session, protein.id)
    unlinked_evidence = make_evidence(db_session, protein.id)

    dossier_id = make_dossier(db_session, protein.id, "Scoped evidence")
    DossierRepository(db_session).add_evidence(dossier_id, linked_evidence.id)
    db_session.commit()

    body = client.get(f"/api/v1/dossiers/{dossier_id}").json()
    assert [entry["evidence_id"] for entry in body["evidence"]] == [linked_evidence.id]
    assert unlinked_evidence.id not in [entry["evidence_id"] for entry in body["evidence"]]


def test_get_dossier_missing_returns_404(client: TestClient) -> None:
    response = client.get("/api/v1/dossiers/nonexistent-id")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"
