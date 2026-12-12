"""BL-12 sequence comparison API tests (deterministic, offline)."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.protein import Protein
from app.utils.sequence import sequence_checksum


def make_protein(
    db: Session,
    *,
    accession: str,
    sequence: str | None,
    checksum: str | None = None,
) -> Protein:
    protein = Protein(
        accession=accession,
        name=f"Protein {accession}",
        organism="Homo sapiens",
        sequence=sequence,
        sequence_length=len(sequence) if sequence else None,
        gene_names=[accession.lower()],
        annotations={},
        source="test_fixture",
        sequence_checksum=checksum,
    )
    db.add(protein)
    db.commit()
    db.refresh(protein)
    return protein


def test_identical_persisted_proteins(client: TestClient, db_session: Session) -> None:
    reference = make_protein(db_session, accession="CMP_0001", sequence="ACDEFGHIKL")
    target = make_protein(db_session, accession="CMP_0002", sequence="ACDEFGHIKL")

    response = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_protein_id": reference.id, "target_protein_id": target.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["identity"] == 1.0
    assert body["coverage"] == 1.0
    assert body["aligned_length"] == 10
    assert body["differences"] == []
    assert body["method"] == "biopython_pairwise"
    assert body["query"]["protein_id"] == reference.id
    assert body["query"]["accession"] == "CMP_0001"
    assert body["query"]["coordinate_system"] == "uniprot_canonical"
    assert body["aligned_query"] == "ACDEFGHIKL"


def test_substitution_raw_sequences(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={
            "query_sequence": "ACDE",
            "target_sequence": "ACVE",
            "query_coordinate_system": "uniprot_canonical",
            "target_coordinate_system": "construct_relative",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["differences"]) == 1
    difference = body["differences"][0]
    assert difference["type"] == "substitution"
    assert difference["query_start"] == 3
    assert difference["target_residues"] == "V"
    assert difference["query_coordinate_system"] == "uniprot_canonical"
    assert difference["target_coordinate_system"] == "construct_relative"
    assert body["identity"] == 0.75


def test_insertion_raw_sequences(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_sequence": "ACDE", "target_sequence": "ACDXE"},
    )
    body = response.json()
    assert response.status_code == 200
    assert [d["type"] for d in body["differences"]] == ["insertion"]
    # No coordinate frame was supplied, so the position is deliberately null.
    assert body["differences"][0]["target_start"] is None
    assert body["differences"][0]["target_residues"] == "X"


def test_deletion_raw_sequences(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_sequence": "ACDXE", "target_sequence": "ACDE"},
    )
    body = response.json()
    assert response.status_code == 200
    assert [d["type"] for d in body["differences"]] == ["deletion"]
    assert body["differences"][0]["query_residues"] == "X"


def test_ambiguous_residues_are_not_resolved(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_sequence": "ACDXZ", "target_sequence": "ACDXZ"},
    )
    body = response.json()
    assert response.status_code == 200
    assert body["identity"] == 1.0
    assert body["differences"] == []


def test_invalid_sequence_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_sequence": "MKTAY123!@#", "target_sequence": "MKTAY"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_SEQUENCE"


def test_unknown_persisted_protein_returns_404(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_protein_id": "does-not-exist", "target_sequence": "ACDE"},
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_protein_without_sequence_is_rejected(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, accession="CMP_NOSEQ", sequence=None)
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_protein_id": protein.id, "target_sequence": "ACDE"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_SEQUENCE"


def test_input_checksums_are_preserved(client: TestClient, db_session: Session) -> None:
    known = sequence_checksum("ACDEFGHIKL")
    reference = make_protein(
        db_session, accession="CMP_CS1", sequence="ACDEFGHIKL", checksum=known
    )
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={
            "query_protein_id": reference.id,
            "target_sequence": "acdefghikl",
        },
    )
    body = response.json()
    assert response.status_code == 200
    assert body["query"]["sequence_checksum"] == known
    assert body["target"]["sequence_checksum"] == sequence_checksum("ACDEFGHIKL")


def test_comparison_is_persisted_and_retrievable(
    client: TestClient, db_session: Session
) -> None:
    reference = make_protein(db_session, accession="CMP_P1", sequence="ACDEFGHIKL")
    target = make_protein(db_session, accession="CMP_P2", sequence="ACDXFGHIKM")

    created = client.post(
        "/api/v1/comparisons/sequence",
        json={"query_protein_id": reference.id, "target_protein_id": target.id},
    ).json()

    fetched = client.get(f"/api/v1/comparisons/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["identity"] == created["identity"]

    listing = client.get(f"/api/v1/comparisons?protein_id={reference.id}")
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] == 1
    assert body["items"][0]["id"] == created["id"]


def test_missing_comparison_returns_404(client: TestClient) -> None:
    response = client.get("/api/v1/comparisons/not-a-real-id")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_request_rejects_two_inputs_for_one_side(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={
            "query_protein_id": "x",
            "query_sequence": "ACDE",
            "target_sequence": "ACDE",
        },
    )
    assert response.status_code == 422


def test_coordinate_frames_are_reported(client: TestClient) -> None:
    response = client.post(
        "/api/v1/comparisons/sequence",
        json={
            "query_sequence": "ACDXE",
            "target_sequence": "ACDE",
            "query_coordinate_system": "uniprot_canonical",
            "target_coordinate_system": "pdb_author",
        },
    )
    body = response.json()
    assert body["query"]["coordinate_system"] == "uniprot_canonical"
    assert body["target"]["coordinate_system"] == "pdb_author"
    assert body["differences"][0]["query_start"] == 4