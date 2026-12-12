"""API tests for the dashboard summary endpoint."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.evidence import Evidence
from app.models.protein import Protein
from app.models.structure import Structure
from app.repositories.dossier_repository import DossierRepository


def make_protein(
    db_session: Session,
    accession: str,
    *,
    created_at: datetime | None = None,
    organism: str | None = "Homo sapiens",
    source: str = "uniprot",
) -> Protein:
    protein = Protein(
        accession=accession,
        name=f"Target {accession}",
        organism=organism,
        sequence="MKTAYIAKQRQISFVKSHFSRQ",
        sequence_length=22,
        gene_names=["g1"],
        annotations={},
        source=source,
    )
    if created_at is not None:
        protein.created_at = created_at
        protein.updated_at = created_at
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)
    return protein


def make_dossier(
    db_session: Session,
    protein_id: str,
    question: str,
    *,
    updated_at: datetime | None = None,
) -> str:
    dossier = DossierRepository(db_session).create(
        protein_id=protein_id, research_question=question
    )
    if updated_at is not None:
        dossier.updated_at = updated_at
    db_session.commit()
    db_session.refresh(dossier)
    return dossier.id


def make_evidence(db_session: Session, protein_id: str) -> Evidence:
    evidence = Evidence(
        entity_type="protein",
        entity_id=protein_id,
        evidence_type="expression_host",
        extracted_claim="A claim.",
        verification_status="unverified",
        provenance={},
    )
    db_session.add(evidence)
    db_session.commit()
    db_session.refresh(evidence)
    return evidence


def make_structure(db_session: Session, protein_id: str) -> Structure:
    structure = Structure(
        protein_id=protein_id,
        pdb_id="4HHB",
        structure_type="experimental",
        source="rcsb",
    )
    db_session.add(structure)
    db_session.commit()
    db_session.refresh(structure)
    return structure


def test_dashboard_summary_empty_database(client: TestClient) -> None:
    response = client.get("/api/v1/dashboard/summary")

    assert response.status_code == 200
    body = response.json()
    assert body["counts"] == {"proteins": 0, "dossiers": 0, "evidence": 0, "structures": 0}
    assert body["recent_proteins"] == []
    assert body["recent_dossiers"] == []
    assert body["recent_window_days"] == 30


def test_dashboard_summary_counts(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, "DB_ACC_1")
    make_evidence(db_session, protein.id)
    make_structure(db_session, protein.id)
    make_dossier(db_session, protein.id, "Q1")

    body = client.get("/api/v1/dashboard/summary").json()

    assert body["counts"] == {"proteins": 1, "dossiers": 1, "evidence": 1, "structures": 1}


def test_dashboard_recent_proteins_ordering_and_window(
    client: TestClient, db_session: Session
) -> None:
    now = datetime.now(UTC)
    old = make_protein(db_session, "DB_ACC_OLD", created_at=now - timedelta(days=60))
    recent_a = make_protein(db_session, "DB_ACC_A", created_at=now - timedelta(days=1))
    recent_b = make_protein(db_session, "DB_ACC_B", created_at=now - timedelta(hours=1))

    body = client.get("/api/v1/dashboard/summary").json()

    recent_ids = [item["id"] for item in body["recent_proteins"]]
    assert old.id not in recent_ids
    assert recent_ids == [recent_b.id, recent_a.id]


def test_dashboard_recent_dossiers_ordering_and_window(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "DB_ACC_D")
    now = datetime.now(UTC)
    old = make_dossier(db_session, protein.id, "Old", updated_at=now - timedelta(days=60))
    recent_a = make_dossier(db_session, protein.id, "A", updated_at=now - timedelta(days=2))
    recent_b = make_dossier(db_session, protein.id, "B", updated_at=now - timedelta(hours=2))

    body = client.get("/api/v1/dashboard/summary").json()

    ids = [item["id"] for item in body["recent_dossiers"]]
    assert old not in ids
    assert ids == [recent_b, recent_a]


def test_dashboard_recent_lists_are_bounded(client: TestClient, db_session: Session) -> None:
    now = datetime.now(UTC)
    for index in range(7):
        make_protein(db_session, f"DB_ACC_L{index}", created_at=now - timedelta(minutes=index))

    body = client.get("/api/v1/dashboard/summary").json()

    assert len(body["recent_proteins"]) == 5