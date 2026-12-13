"""Offline tests for LIT-3B Evidence review, corrections, optimistic locking & audit trail."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.evidence import Evidence


def _seed_evidence(db: Session) -> Evidence:
    ev = Evidence(
        entity_type="protein",
        entity_id="prot-review-1",
        evidence_type="experimental_construct",
        claim_category="construct",
        extracted_claim="Reported construct residues 25-310",
        source_excerpt="Construct spanning residues 25-310.",
        structured_payload={
            "construct_name": "P04637_25_310",
            "start_residue": 25,
            "end_residue": 310,
            "coordinate_system": "uniprot_canonical",
            "tags": ["His6"],
            "deletions": [],
            "original_text": "residues 25-310",
            "validation_warnings": [],
        },
        assertion_mode="explicit",
        verification_status="unverified",
        version=0,
        provenance={},
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return ev


def test_evidence_review_decisions_correction_history_and_optimistic_locking(
    client: TestClient, db_session: Session
) -> None:
    ev = _seed_evidence(db_session)

    # 1. Verify claim + apply corrected_payload (original structured_payload must stay untouched!)
    r1 = client.post(
        f"/api/v1/evidence/{ev.id}/review",
        json={
            "expected_version": 0,
            "decision": "verified",
            "reviewer": "Dr. A. Biologist",
            "notes": "Confirmed boundaries against Methods.",
            "corrected_payload": {
                "construct_name": "P04637_25_312",
                "start_residue": 25,
                "end_residue": 312,
                "coordinate_system": "uniprot_canonical",
                "tags": ["His6"],
                "deletions": [],
                "original_text": "residues 25-310",
                "validation_warnings": [],
            },
        },
    )
    assert r1.status_code == 200
    b1 = r1.json()
    assert b1["verification_status"] == "verified"
    assert b1["version"] == 1
    assert b1["structured_payload"]["end_residue"] == 310  # original preserved!
    assert b1["corrected_payload"]["end_residue"] == 312
    assert len(b1["review_history"]) == 1
    assert b1["review_history"][0]["previous_status"] == "unverified"
    assert b1["review_history"][0]["review_status"] == "verified"
    assert b1["review_history"][0]["reviewer"] == "Dr. A. Biologist"

    # 2. Stale expected_version -> 409 REVIEW_CONFLICT
    r_stale = client.post(
        f"/api/v1/evidence/{ev.id}/review",
        json={"expected_version": 0, "decision": "rejected", "notes": "Stale attempt"},
    )
    assert r_stale.status_code == 409
    assert r_stale.json()["error"]["code"] == "REVIEW_CONFLICT"

    # 3. Dispute decision -> appends second ReviewRecord
    r2 = client.post(
        f"/api/v1/evidence/{ev.id}/review",
        json={
            "expected_version": 1,
            "decision": "disputed",
            "reviewer": "Dr. B. Reviewer",
            "notes": "Conflicting boundary in Fig. 2.",
        },
    )
    assert r2.status_code == 200
    b2 = r2.json()
    assert b2["verification_status"] == "disputed"
    assert b2["version"] == 2
    assert len(b2["review_history"]) == 2
    assert b2["review_history"][1]["previous_status"] == "verified"
    assert b2["review_history"][1]["review_status"] == "disputed"

    # 4. Reject decision -> appends third ReviewRecord
    r3 = client.post(
        f"/api/v1/evidence/{ev.id}/review",
        json={"expected_version": 2, "decision": "rejected", "notes": "False positive"},
    )
    assert r3.status_code == 200
    assert r3.json()["verification_status"] == "rejected"
    assert len(r3.json()["review_history"]) == 3

    # 5. Invalid corrected_payload (end < start) -> 422 INVALID_EVIDENCE_PAYLOAD
    r_bad = client.post(
        f"/api/v1/evidence/{ev.id}/review",
        json={
            "expected_version": 3,
            "corrected_payload": {
                "start_residue": 300,
                "end_residue": 100,
                "coordinate_system": "uniprot_canonical",
                "original_text": "bad",
            },
        },
    )
    assert r_bad.status_code == 422
    assert r_bad.json()["error"]["code"] == "INVALID_EVIDENCE_PAYLOAD"


def test_atomic_review_conflict_when_concurrent_update_advances_version(
    client: TestClient, db_session: Session, monkeypatch: object
) -> None:
    from sqlalchemy import func, select, update

    from app.models.review_record import ReviewRecord
    from app.repositories.evidence_repository import EvidenceRepository

    ev = _seed_evidence(db_session)
    original_atomic = EvidenceRepository.atomic_apply_review_update

    def race_interceptor(self: EvidenceRepository, **kwargs: object) -> bool:
        # Simulate another concurrent transaction committing version 0 -> 1 right before our UPDATE
        self.session.execute(
            update(Evidence).where(Evidence.id == ev.id).values(version=Evidence.version + 1)
        )
        self.session.commit()
        return original_atomic(self, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(EvidenceRepository, "atomic_apply_review_update", race_interceptor)  # type: ignore[attr-defined]

    resp = client.post(
        f"/api/v1/evidence/{ev.id}/review",
        json={"expected_version": 0, "decision": "verified", "notes": "Loser of race"},
    )
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "REVIEW_CONFLICT"
    # Loser transaction rolled back -> zero ReviewRecord rows persisted by loser
    assert db_session.scalar(select(func.count()).select_from(ReviewRecord)) == 0
