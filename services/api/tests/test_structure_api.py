"""API tests for structure listing and backend-mediated coordinate retrieval."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_rcsb_client
from app.core.exceptions import (
    ExternalIntegrationError,
    InvalidStructureDataError,
    UpstreamTimeoutError,
)
from app.integrations.rcsb.schemas import RcsbCoordinatesPayload
from app.models.protein import Protein
from app.models.structure import Structure

VALID_PDB = (
    "ATOM      1  CA  ALA A   1      11.104  13.207   2.100  1.00 20.00           C\n"
    "ATOM      2  CA  GLY A   2      12.104  14.207   3.100  1.00 20.00           C\n"
    "END\n"
)


def make_protein(db_session: Session, accession: str = "ST_ACC_1") -> Protein:
    protein = Protein(
        accession=accession,
        name="Structure Target",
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


def make_structure(
    db_session: Session,
    protein_id: str,
    *,
    pdb_id: str | None = "4HHB",
    structure_type: str = "experimental",
    source: str = "rcsb",
) -> Structure:
    structure = Structure(
        protein_id=protein_id,
        pdb_id=pdb_id,
        structure_type=structure_type,
        source=source,
        experimental_method="X-RAY DIFFRACTION",
        resolution=1.74,
        provenance={"source_name": "rcsb"},
    )
    db_session.add(structure)
    db_session.commit()
    db_session.refresh(structure)
    return structure


def coordinates_payload(pdb_id: str = "4HHB") -> RcsbCoordinatesPayload:
    return RcsbCoordinatesPayload(
        pdb_id=pdb_id,
        coordinates=VALID_PDB,
        source_name="rcsb",
        source_identifier=pdb_id,
        source_url=f"https://files.rcsb.org/download/{pdb_id}.pdb",
        retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
    )


class FakeRcsbClient:
    """Dependency double for the P3 RCSB client (no network)."""

    def __init__(
        self,
        payload: RcsbCoordinatesPayload | None = None,
        error: Exception | None = None,
    ) -> None:
        self.payload = payload
        self.error = error
        self.calls: list[str] = []

    async def fetch_coordinates(self, pdb_id: str) -> RcsbCoordinatesPayload | None:
        self.calls.append(pdb_id)
        if self.error is not None:
            raise self.error
        return self.payload


def override_rcsb(client: TestClient, fake: FakeRcsbClient) -> None:
    client.app.dependency_overrides[get_rcsb_client] = lambda: fake


def test_list_structures_by_protein(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session)
    first = make_structure(db_session, protein.id, pdb_id="1ABC")
    second = make_structure(
        db_session, protein.id, pdb_id="2DEF", structure_type="predicted", source="alphafold"
    )

    response = client.get(f"/api/v1/structures?protein_id={protein.id}")

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert {item["id"] for item in body["items"]} == {first.id, second.id}
    assert all(item["protein_id"] == protein.id for item in body["items"])


def test_list_structures_empty(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, "ST_ACC_2")

    response = client.get(f"/api/v1/structures?protein_id={protein.id}")

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "limit": 20, "offset": 0}


def test_list_structures_excludes_other_proteins(
    client: TestClient, db_session: Session
) -> None:
    matching = make_protein(db_session, "ST_ACC_3")
    other = make_protein(db_session, "ST_ACC_4")
    expected = make_structure(db_session, matching.id, pdb_id="1AAA")
    make_structure(db_session, other.id, pdb_id="9ZZZ")

    body = client.get(f"/api/v1/structures?protein_id={matching.id}").json()

    assert [item["id"] for item in body["items"]] == [expected.id]


def test_list_structures_pagination(client: TestClient, db_session: Session) -> None:
    protein = make_protein(db_session, "ST_ACC_5")
    for index in range(3):
        make_structure(db_session, protein.id, pdb_id=f"1A{index}Z")

    first = client.get(
        f"/api/v1/structures?protein_id={protein.id}&limit=2&offset=0"
    ).json()
    second = client.get(
        f"/api/v1/structures?protein_id={protein.id}&limit=2&offset=2"
    ).json()

    assert first["total"] == 3 and second["total"] == 3
    assert len(first["items"]) == 2 and len(second["items"]) == 1


def test_get_structure_coordinates_success(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "ST_ACC_6")
    structure = make_structure(db_session, protein.id, pdb_id="4HHB")
    fake = FakeRcsbClient(payload=coordinates_payload("4HHB"))
    override_rcsb(client, fake)

    response = client.get(f"/api/v1/structures/{structure.id}/coordinates")

    assert response.status_code == 200
    body = response.json()
    assert body["structure_id"] == structure.id
    assert body["protein_id"] == protein.id
    assert body["pdb_id"] == "4HHB"
    assert body["format"] == "pdb"
    assert body["coordinates"] == VALID_PDB
    assert body["source"] == "rcsb"
    assert body["source_url"].endswith("/4HHB.pdb")
    assert body["provenance"] == {"source_name": "rcsb"}
    assert fake.calls == ["4HHB"]


def test_get_structure_coordinates_structure_not_found(client: TestClient) -> None:
    override_rcsb(client, FakeRcsbClient(payload=coordinates_payload()))

    response = client.get("/api/v1/structures/nonexistent-id/coordinates")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_get_structure_coordinates_without_pdb_id(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "ST_ACC_7")
    structure = make_structure(db_session, protein.id, pdb_id=None)
    override_rcsb(client, FakeRcsbClient(payload=coordinates_payload()))

    response = client.get(f"/api/v1/structures/{structure.id}/coordinates")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "STRUCTURE_COORDINATES_UNAVAILABLE"


@pytest.mark.parametrize("malformed_pdb_id", ["ABCDE", "1A", "1A-B", " "])
def test_get_structure_coordinates_rejects_malformed_persisted_pdb_id(
    client: TestClient, db_session: Session, malformed_pdb_id: str
) -> None:
    protein = make_protein(db_session, "ST_ACC_13")
    structure = make_structure(db_session, protein.id, pdb_id=malformed_pdb_id)
    fake = FakeRcsbClient(payload=coordinates_payload("4HHB"))
    override_rcsb(client, fake)

    response = client.get(f"/api/v1/structures/{structure.id}/coordinates")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "STRUCTURE_COORDINATES_UNAVAILABLE"
    # The malformed identifier is rejected before the integration is invoked.
    assert fake.calls == []


def test_get_structure_coordinates_external_unavailable(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "ST_ACC_8")
    structure = make_structure(db_session, protein.id, pdb_id="9ZZZ")
    override_rcsb(client, FakeRcsbClient(payload=None))

    response = client.get(f"/api/v1/structures/{structure.id}/coordinates")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "EXTERNAL_STRUCTURE_UNAVAILABLE"


def test_get_structure_coordinates_external_failure(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "ST_ACC_9")
    structure = make_structure(db_session, protein.id)
    override_rcsb(
        client, FakeRcsbClient(error=ExternalIntegrationError("rcsb", "upstream exploded"))
    )

    response = client.get(f"/api/v1/structures/{structure.id}/coordinates")

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "EXTERNAL_INTEGRATION_ERROR"


def test_get_structure_coordinates_timeout(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "ST_ACC_10")
    structure = make_structure(db_session, protein.id)
    override_rcsb(
        client, FakeRcsbClient(error=UpstreamTimeoutError("rcsb", "timed out"))
    )

    response = client.get(f"/api/v1/structures/{structure.id}/coordinates")

    assert response.status_code == 504
    assert response.json()["error"]["code"] == "UPSTREAM_TIMEOUT"


def test_get_structure_coordinates_invalid_data(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "ST_ACC_11")
    structure = make_structure(db_session, protein.id)
    override_rcsb(
        client, FakeRcsbClient(error=InvalidStructureDataError("rcsb", "no atoms"))
    )

    response = client.get(f"/api/v1/structures/{structure.id}/coordinates")

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "INVALID_STRUCTURE_DATA"


def test_get_structure_coordinates_ignores_client_supplied_url(
    client: TestClient, db_session: Session
) -> None:
    protein = make_protein(db_session, "ST_ACC_12")
    structure = make_structure(db_session, protein.id, pdb_id="4HHB")
    fake = FakeRcsbClient(payload=coordinates_payload("4HHB"))
    override_rcsb(client, fake)

    response = client.get(
        f"/api/v1/structures/{structure.id}/coordinates"
        "?url=https://evil.example/arbitrary.pdb"
    )

    assert response.status_code == 200
    # The persisted PDB id is used; the arbitrary URL is ignored entirely.
    assert fake.calls == ["4HHB"]