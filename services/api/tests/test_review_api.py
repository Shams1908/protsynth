"""BL-11 human review workflow tests (append-only, optimistic locking)."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai.providers.base import EvidenceCitation
from app.models.evidence import Evidence
from app.models.finding import Finding
from app.models.protein import Protein
from app.repositories.dossier_repository import DossierRepository
from app.repositories.finding_repository import FindingRepository


def seed_review(db: Session) -> dict[str, str]:
    protein = Protein(
        accession="REV_0001",
        name="Review Target",
        organism="Homo sapiens",
        sequence="MKTAYIAK",
        sequence_length=8,
        gene_names=[],
        annotations={},
        source="test_fixture",
    )
    db.add(protein)
    db.flush()

    evidence = Evidence(
        entity_type="protein",
        entity_id=protein.id,
        evidence_type="expression_host",
        extracted_claim="The construct was expressed in E. coli BL21(DE3).",
        source_excerpt="Expressed in E. coli BL21(DE3).",
        verification_status="unverified",
        provenance={"source_name": "europe_pmc", "source_identifier": "PMID:123"},
    )
    db.add(evidence)
    db.flush()

    dossier = DossierRepository(db).create(
        protein_id=protein.id, research_question="Expression host?"
    )
    db.flush()
    DossierRepository(db).add_evidence(dossier.id, evidence.id)

    finding = FindingRepository(db).create(
        dossier_id=dossier.id,
        statement="The construct was expressed in E. coli.",
        finding_type="expression_host",
        citations=[EvidenceCitation(evidence_id=evidence.id, quote="E. coli BL21(DE3)")],
        uncertainties=["Single reported source."],
    )
    db.commit()
    return {
        "protein_id": protein.id,
        "evidence_id": evidence.id,
        "dossier_id": dossier.id,
        "finding_id": finding.id,
    }


def test_pending_review_is_listed_with_resolved_evidence(
    client: TestClient, db_session: Session
) -> None:
    ids = seed_review(db_session)

    response = client.get("/api/v1/reviews")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 1
    item = body["items"][0]
    assert item["finding_id"] == ids["finding_id"]
    assert item["review_status"] == "pending"
    assert item["protein_id"] == ids["protein_id"]
    assert item["resolved_citations"][0]["evidence_id"] == ids["evidence_id"]
    assert item["resolved_citations"][0]["evidence"]["source_excerpt"]
    assert item["missing_evidence_ids"] == []


def test_approve_preserves_original_and_appends_history(
    client: TestClient, db_session: Session
) -> None:
    ids = seed_review(db_session)

    response = client.post(
        f"/api/v1/reviews/{ids['finding_id']}/decision",
        json={"decision": "approved", "reviewer": "Dr. Ada", "notes": "Confirmed."},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["review_status"] == "approved"
    assert body["version"] == 1
    assert body["statement"] == "The construct was expressed in E. coli."
    assert body["revised_statement"] is None
    assert len(body["history"]) == 1
    assert body["history"][0]["previous_status"] == "pending"
    assert body["history"][0]["review_status"] == "approved"
    assert body["history"][0]["reviewer"] == "Dr. Ada"

    # Evidence is never modified by an approval.
    evidence = db_session.get(Evidence, ids["evidence_id"])
    assert evidence is not None
    assert evidence.verification_status == "unverified"


def test_reject_decision(client: TestClient, db_session: Session) -> None:
    ids = seed_review(db_session)
    response = client.post(
        f"/api/v1/reviews/{ids['finding_id']}/decision",
        json={"decision": "rejected", "notes": "Insufficient support."},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["review_status"] == "rejected"
    # No identity supplied: represented honestly, never invented.
    assert body["history"][0]["reviewer"] == "anonymous researcher"


def test_request_revision_keeps_original_statement(
    client: TestClient, db_session: Session
) -> None:
    ids = seed_review(db_session)
    response = client.post(
        f"/api/v1/reviews/{ids['finding_id']}/decision",
        json={
            "decision": "revised",
            "revised_statement": "The construct was expressed in E. coli BL21(DE3).",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["review_status"] == "revised"
    assert body["statement"] == "The construct was expressed in E. coli."
    assert body["revised_statement"].endswith("BL21(DE3).")


def test_revision_requires_a_statement(client: TestClient, db_session: Session) -> None:
    ids = seed_review(db_session)
    response = client.post(
        f"/api/v1/reviews/{ids['finding_id']}/decision",
        json={"decision": "revised"},
    )
    assert response.status_code == 422


def test_invalid_transition_is_rejected(client: TestClient, db_session: Session) -> None:
    ids = seed_review(db_session)
    url = f"/api/v1/reviews/{ids['finding_id']}/decision"
    assert client.post(url, json={"decision": "approved"}).status_code == 200
    # Approving again (same state) is not a permitted transition.
    response = client.post(url, json={"decision": "approved"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_REVIEW_TRANSITION"


def test_history_is_append_only_and_ordered(client: TestClient, db_session: Session) -> None:
    ids = seed_review(db_session)
    url = f"/api/v1/reviews/{ids['finding_id']}/decision"
    client.post(url, json={"decision": "approved", "reviewer": "R1"})
    client.post(url, json={"decision": "rejected", "reviewer": "R2"})

    detail = client.get(f"/api/v1/reviews/{ids['finding_id']}").json()
    assert [entry["review_status"] for entry in detail["history"]] == ["approved", "rejected"]
    assert detail["history"][0]["previous_status"] == "pending"
    assert detail["history"][1]["previous_status"] == "approved"
    assert detail["review_status"] == "rejected"

    # The underlying finding still has exactly two audit rows and an unchanged
    # original statement.
    finding = db_session.get(Finding, ids["finding_id"])
    assert finding is not None
    assert finding.statement == "The construct was expressed in E. coli."


def test_annotation_does_not_change_decision(
    client: TestClient, db_session: Session
) -> None:
    ids = seed_review(db_session)
    response = client.post(
        f"/api/v1/reviews/{ids['finding_id']}/annotations",
        json={"notes": "Consider the second cohort.", "reviewer": "Dr. B"},
    )
    assert response.status_code == 201, response.text
    assert response.json()["record_type"] == "annotation"

    detail = client.get(f"/api/v1/reviews/{ids['finding_id']}").json()
    assert detail["review_status"] == "pending"
    assert detail["version"] == 0
    assert len(detail["history"]) == 1
    assert detail["history"][0]["review_notes"] == "Consider the second cohort."


def test_stale_version_is_rejected(client: TestClient, db_session: Session) -> None:
    ids = seed_review(db_session)
    url = f"/api/v1/reviews/{ids['finding_id']}/decision"
    assert client.post(url, json={"decision": "approved"}).status_code == 200

    response = client.post(
        url,
        json={"decision": "rejected", "expected_version": 0},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "REVIEW_CONFLICT"


def test_filtering_and_pagination(client: TestClient, db_session: Session) -> None:
    ids = seed_review(db_session)
    # Approve the only finding: it should leave the default pending list.
    client.post(
        f"/api/v1/reviews/{ids['finding_id']}/decision", json={"decision": "approved"}
    )

    pending = client.get("/api/v1/reviews?review_status=pending").json()
    assert pending["total"] == 0
    approved = client.get("/api/v1/reviews?review_status=approved").json()
    assert approved["total"] == 1
    scoped = client.get(
        f"/api/v1/reviews?review_status=approved&protein_id={ids['protein_id']}"
    ).json()
    assert scoped["total"] == 1
    other = client.get("/api/v1/reviews?review_status=approved&protein_id=nope").json()
    assert other["total"] == 0

    page = client.get("/api/v1/reviews?limit=1&offset=1&review_status=approved").json()
    assert page["items"] == []


def test_missing_finding_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/reviews/missing").status_code == 404
    assert (
        client.post(
            "/api/v1/reviews/missing/decision", json={"decision": "approved"}
        ).status_code
        == 404
    )