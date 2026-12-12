"""API tests for the database-derived analytics overview endpoint."""

from __future__ import annotations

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
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)
    return protein


def make_dossier(
    db_session: Session,
    protein_id: str,
    status: str = "open",
    question: str = "Q",
) -> None:
    DossierRepository(db_session).create(
        protein_id=protein_id, research_question=question, status=status
    )
    db_session.commit()


def make_evidence(db_session: Session, protein_id: str, verification_status: str) -> None:
    db_session.add(
        Evidence(
            entity_type="protein",
            entity_id=protein_id,
            evidence_type="expression_host",
            extracted_claim="A claim.",
            verification_status=verification_status,
            provenance={},
        )
    )
    db_session.commit()


def make_structure(db_session: Session, protein_id: str, structure_type: str, source: str) -> None:
    db_session.add(
        Structure(
            protein_id=protein_id,
            pdb_id="4HHB",
            structure_type=structure_type,
            source=source,
        )
    )
    db_session.commit()


def test_analytics_overview_empty_database(client: TestClient) -> None:
    body = client.get("/api/v1/analytics/overview").json()

    assert body["proteins"] == {"total": 0, "by_organism": [], "by_source": []}
    assert body["dossiers"] == {"total": 0, "by_status": []}
    assert body["evidence"] == {"total": 0, "by_verification_status": []}
    assert body["structures"] == {"total": 0, "by_type": [], "by_source": []}


def test_analytics_protein_grouping_and_ordering(
    client: TestClient, db_session: Session
) -> None:
    make_protein(db_session, "AN_ACC_1", organism="Homo sapiens", source="uniprot")
    make_protein(db_session, "AN_ACC_2", organism="Homo sapiens", source="uniprot")
    make_protein(db_session, "AN_ACC_3", organism="Escherichia coli", source="test_fixture")
    make_protein(db_session, "AN_ACC_4", organism=None, source="uniprot")

    body = client.get("/api/v1/analytics/overview").json()

    proteins = body["proteins"]
    assert proteins["total"] == 4
    assert proteins["by_organism"][0] == {"organism": "Homo sapiens", "count": 2}
    organisms = {bucket["organism"]: bucket["count"] for bucket in proteins["by_organism"]}
    assert organisms == {"Homo sapiens": 2, "Escherichia coli": 1, None: 1}
    sources = {bucket["source"]: bucket["count"] for bucket in proteins["by_source"]}
    assert sources == {"uniprot": 3, "test_fixture": 1}


def test_analytics_dossier_status_grouping(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, "AN_ACC_D")
    # A protein may only have one dossier per research question, so distinct
    # questions are used to produce multiple dossiers for the grouping test.
    make_dossier(db_session, protein.id, status="open", question="Q1")
    make_dossier(db_session, protein.id, status="open", question="Q2")
    make_dossier(db_session, protein.id, status="closed", question="Q3")

    body = client.get("/api/v1/analytics/overview").json()

    dossiers = body["dossiers"]
    assert dossiers["total"] == 3
    statuses = {bucket["status"]: bucket["count"] for bucket in dossiers["by_status"]}
    assert statuses == {"open": 2, "closed": 1}
    assert dossiers["by_status"][0] == {"status": "open", "count": 2}


def test_analytics_evidence_and_structure_grouping(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "AN_ACC_E")
    make_evidence(db_session, protein.id, "unverified")
    make_evidence(db_session, protein.id, "verified")
    make_structure(db_session, protein.id, "experimental", "rcsb")
    make_structure(db_session, protein.id, "predicted", "alphafold")

    body = client.get("/api/v1/analytics/overview").json()

    assert body["evidence"]["total"] == 2
    verification = {
        bucket["verification_status"]: bucket["count"]
        for bucket in body["evidence"]["by_verification_status"]
    }
    assert verification == {"unverified": 1, "verified": 1}

    structures = body["structures"]
    assert structures["total"] == 2
    types = {bucket["structure_type"]: bucket["count"] for bucket in structures["by_type"]}
    assert types == {"experimental": 1, "predicted": 1}
    sources = {bucket["source"]: bucket["count"] for bucket in structures["by_source"]}
    assert sources == {"rcsb": 1, "alphafold": 1}