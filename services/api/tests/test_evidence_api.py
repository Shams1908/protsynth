"""API tests for entity-scoped evidence listing and evidence detail."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.evidence import Evidence
from app.models.protein import Protein


def make_protein(db_session: Session, accession: str, name: str = "Evidence Target") -> Protein:
    protein = Protein(
        accession=accession,
        name=name,
        organism="Homo sapiens",
        sequence="MKTAYIAKQRQISFVKSHFSRQ",
        sequence_length=22,
        gene_names=["g1"],
        annotations={},
        source="test_fixture",
    )
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)
    return protein


def make_evidence(
    db_session: Session,
    protein_id: str,
    evidence_type: str = "expression_host",
    claim: str = "A claim.",
) -> Evidence:
    evidence = Evidence(
        entity_type="protein",
        entity_id=protein_id,
        evidence_type=evidence_type,
        extracted_claim=claim,
        source_excerpt="Source excerpt.",
        verification_status="unverified",
        provenance={},
    )
    db_session.add(evidence)
    db_session.commit()
    db_session.refresh(evidence)
    return evidence


def test_list_evidence_for_protein(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, "EV_ACC_1")
    first = make_evidence(db_session, protein.id, claim="First claim.")
    second = make_evidence(db_session, protein.id, claim="Second claim.")

    response = client.get(
        f"/api/v1/evidence?entity_type=protein&entity_id={protein.id}"
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert body["limit"] == 20
    assert body["offset"] == 0
    assert {item["id"] for item in body["items"]} == {first.id, second.id}
    assert all(
        item["entity_type"] == "protein" and item["entity_id"] == protein.id
        for item in body["items"]
    )


def test_list_evidence_empty_for_protein(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, "EV_ACC_2")

    response = client.get(
        f"/api/v1/evidence?entity_type=protein&entity_id={protein.id}"
    )

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "limit": 20, "offset": 0}


def test_list_evidence_pagination_and_total(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, "EV_ACC_3")
    ids = {
        make_evidence(db_session, protein.id, claim=f"Claim {index}.").id
        for index in range(3)
    }

    first = client.get(
        f"/api/v1/evidence?entity_type=protein&entity_id={protein.id}&limit=2&offset=0"
    ).json()
    second = client.get(
        f"/api/v1/evidence?entity_type=protein&entity_id={protein.id}&limit=2&offset=2"
    ).json()

    assert first["total"] == 3 and second["total"] == 3
    assert len(first["items"]) == 2
    assert len(second["items"]) == 1
    returned = {item["id"] for item in first["items"]} | {
        item["id"] for item in second["items"]
    }
    assert returned == ids


def test_list_evidence_returns_only_associated_entity(
    client: TestClient, db_session: Session
) -> None:
    matching = make_protein(db_session, "EV_ACC_4")
    other = make_protein(db_session, "EV_ACC_5")
    expected = make_evidence(db_session, matching.id, claim="Belongs to first.")
    unrelated = make_evidence(db_session, other.id, claim="Belongs to second.")

    body = client.get(
        f"/api/v1/evidence?entity_type=protein&entity_id={matching.id}"
    ).json()

    returned_ids = [item["id"] for item in body["items"]]
    assert returned_ids == [expected.id]
    assert unrelated.id not in returned_ids


def test_list_evidence_rejects_unsupported_entity_type(client: TestClient) -> None:
    response = client.get("/api/v1/evidence?entity_type=construct&entity_id=abc")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UNSUPPORTED_ENTITY_TYPE"


def test_list_evidence_requires_entity_parameters(client: TestClient) -> None:
    assert client.get("/api/v1/evidence").status_code == 422
    assert client.get("/api/v1/evidence?entity_type=protein").status_code == 422
    assert client.get("/api/v1/evidence?entity_id=abc").status_code == 422


def test_list_evidence_invalid_pagination(client: TestClient) -> None:
    base = "/api/v1/evidence?entity_type=protein&entity_id=abc"
    assert client.get(f"{base}&limit=0").status_code == 422
    assert client.get(f"{base}&offset=-1").status_code == 422


def test_get_evidence_by_id_remains_functional(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "EV_ACC_6")
    evidence = make_evidence(db_session, protein.id, claim="Detail claim.")

    response = client.get(f"/api/v1/evidence/{evidence.id}")

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == evidence.id
    assert body["extracted_claim"] == "Detail claim."
    assert body["entity_id"] == protein.id