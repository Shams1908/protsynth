"""Tests for initial versioned API endpoints and domain persistence."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.construct import Construct
from app.models.evidence import Evidence
from app.models.protein import Protein
from app.models.structure import Structure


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


def _make_protein(db_session: Session) -> Protein:
    protein = Protein(
        accession="ENTITY_ACC_001",
        name="Entity Target",
        organism="Escherichia coli",
        sequence="MKTAYIAKQR",
        sequence_length=10,
        gene_names=["ent"],
        annotations={},
        source="test_fixture",
    )
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)
    return protein


def test_get_construct_by_id(client: TestClient, db_session: Session) -> None:
    protein = _make_protein(db_session)
    construct = Construct(
        protein_id=protein.id,
        construct_name="SYNTH-C1",
        sequence="ACDEFG",
        start_residue=1,
        end_residue=6,
        mutations=[],
        tags=[],
        experimental_conditions={},
    )
    db_session.add(construct)
    db_session.commit()
    db_session.refresh(construct)

    response = client.get(f"/api/v1/constructs/{construct.id}")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == construct.id
    assert body["protein_id"] == protein.id
    assert body["construct_name"] == "SYNTH-C1"
    assert body["start_residue"] == 1


def test_get_structure_by_id(client: TestClient, db_session: Session) -> None:
    protein = _make_protein(db_session)
    structure = Structure(
        protein_id=protein.id,
        pdb_id="1ABC",
        structure_type="experimental",
        source="rcsb",
        provenance={"source_name": "rcsb"},
    )
    db_session.add(structure)
    db_session.commit()
    db_session.refresh(structure)

    response = client.get(f"/api/v1/structures/{structure.id}")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == structure.id
    assert body["pdb_id"] == "1ABC"
    assert body["structure_type"] == "experimental"
    assert body["provenance"] == {"source_name": "rcsb"}


def test_get_evidence_by_id(client: TestClient, db_session: Session) -> None:
    protein = _make_protein(db_session)
    evidence = Evidence(
        entity_type="protein",
        entity_id=protein.id,
        evidence_type="expression_host",
        extracted_claim="Construct was expressed in E. coli BL21(DE3).",
        source_excerpt="Expressed in E. coli BL21(DE3).",
        verification_status="unverified",
        provenance={},
    )
    db_session.add(evidence)
    db_session.commit()
    db_session.refresh(evidence)

    response = client.get(f"/api/v1/evidence/{evidence.id}")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == evidence.id
    assert body["entity_id"] == protein.id
    assert body["extracted_claim"].startswith("Construct was expressed")
    assert body["verification_status"] == "unverified"


def test_search_proteins_returns_empty_results(client: TestClient) -> None:
    response = client.post("/api/v1/proteins/search", json={"query": "P04637"})
    assert response.status_code == 200
    body = response.json()
    assert body["items"] == []
    assert body["total"] == 0
    assert body["external_candidates"] == []


def test_missing_entities_return_404(client: TestClient) -> None:
    for path in (
        "/api/v1/proteins/nonexistent-id",
        "/api/v1/dossiers/nonexistent-id",
        "/api/v1/constructs/nonexistent-id",
        "/api/v1/structures/nonexistent-id",
        "/api/v1/evidence/nonexistent-id",
    ):
        response = client.get(path)
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"
