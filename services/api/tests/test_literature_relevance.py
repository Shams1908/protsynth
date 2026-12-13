"""Offline tests for LIT-2 deterministic heuristic relevance & dual-hash staleness."""

from collections.abc import Generator
from typing import Any

import httpx
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_europe_pmc_client
from app.integrations.europe_pmc.client import EuropePmcClient
from app.main import create_app
from app.models.protein import Protein
from app.models.publication import Publication
from app.modules.literature.relevance import (
    RELEVANCE_RULE_VERSION,
    assess_protein_publication_relevance,
)


def _make_protein(
    db: Session,
    *,
    accession: str = "P04637",
    name: str = "Cellular tumor antigen p53",
    organism: str | None = "Homo sapiens",
    gene_names: list[str] | None = None,
) -> Protein:
    protein = Protein(
        accession=accession,
        name=name,
        organism=organism,
        sequence="MEEPQSDPSV",
        sequence_length=10,
        gene_names=gene_names if gene_names is not None else ["TP53"],
        annotations={},
        source="uniprot",
    )
    db.add(protein)
    db.commit()
    db.refresh(protein)
    return protein


def _build_client(db_session: Session, handler: Any) -> Generator[TestClient, None, None]:
    app = create_app()

    def override_db() -> Generator[Session, None, None]:
        yield db_session

    def override_epmc() -> EuropePmcClient:
        return EuropePmcClient(transport=httpx.MockTransport(handler))

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_europe_pmc_client] = override_epmc
    with TestClient(app) as client:
        yield client


def test_exact_accession_and_no_repetition_inflation(db_session: Session) -> None:
    protein = _make_protein(db_session)
    pub_once = Publication(
        external_id="europe_pmc:MED:2001",
        title="Structural analysis of P04637 in Homo sapiens",
        authors=[],
        abstract="We expressed TP53 in mammalian cells.",
        keywords=["TP53"],
    )
    pub_repeated = Publication(
        external_id="europe_pmc:MED:2002",
        title="Structural analysis of P04637 in Homo sapiens",
        authors=[],
        abstract="TP53 TP53 TP53 TP53 TP53 TP53 in mammalian cells.",
        keywords=["TP53"],
    )
    r1 = assess_protein_publication_relevance(protein, pub_once)
    r2 = assess_protein_publication_relevance(protein, pub_repeated)
    assert r1.tier == "high"
    assert r1.score == r2.score
    assert any(s["signal_type"] == "accession_exact" for s in r1.signals)
    assert any(s["signal_type"] == "organism_exact_species" for s in r1.signals)


def test_ambiguous_short_gene_symbol_and_common_word_false_positives(db_session: Session) -> None:
    protein = _make_protein(
        db_session,
        accession="P04040",
        name="Catalase",
        organism="Homo sapiens",
        gene_names=["CAT", "WAS"],
    )
    # Lowercase English words "cat" and "was" must NOT match short ambiguous symbols
    pub_english = Publication(
        external_id="europe_pmc:MED:2003",
        title="The cat was sleeping on the laboratory mat",
        authors=[],
        abstract="This sentence was about a cat, not a protein.",
        keywords=[],
    )
    r_eng = assess_protein_publication_relevance(protein, pub_english)
    assert r_eng.tier == "low"
    assert r_eng.score == 0.0
    assert not any("gene_symbol" in s["signal_type"] for s in r_eng.signals)

    # Uppercase "CAT" without corroboration -> ambiguous signal only (stays low)
    pub_ambig = Publication(
        external_id="europe_pmc:MED:2004",
        title="CAT scan imaging methodology",
        authors=[],
        abstract="Computed tomography imaging protocol.",
        keywords=[],
    )
    r_ambig = assess_protein_publication_relevance(protein, pub_ambig)
    assert r_ambig.tier == "low"
    assert any(
        s["signal_type"] == "gene_symbol_ambiguous" and s["polarity"] == "ambiguous"
        for s in r_ambig.signals
    )


def test_organism_species_vs_genus_vs_common_vs_conflict(db_session: Session) -> None:
    protein = _make_protein(
        db_session,
        accession="P11111",
        name="Synthetic Enzyme Alpha",
        organism="Homo sapiens",
        gene_names=["SYNEA"],
    )
    pub_genus = Publication(
        external_id="europe_pmc:MED:2005",
        title="SYNEA in Homo evolution",
        authors=[],
        abstract=None,
        keywords=[],
    )
    r_genus = assess_protein_publication_relevance(protein, pub_genus)
    assert any(s["signal_type"] == "organism_genus_only" for s in r_genus.signals)
    assert any(s["signal_type"] == "no_abstract_available" for s in r_genus.signals)

    pub_common = Publication(
        external_id="europe_pmc:MED:2006",
        title="SYNEA expression in human cells",
        authors=[],
        abstract="Human cell culture expression.",
        keywords=[],
    )
    r_common = assess_protein_publication_relevance(protein, pub_common)
    assert any(s["signal_type"] == "organism_common_name" for s in r_common.signals)

    pub_conflict = Publication(
        external_id="europe_pmc:MED:2007",
        title="SYNEA characterization in Mus musculus",
        authors=[],
        abstract="Mouse model only.",
        keywords=[],
    )
    r_conflict = assess_protein_publication_relevance(protein, pub_conflict)
    assert any(
        s["signal_type"] == "organism_conflict" and s["polarity"] == "negative"
        for s in r_conflict.signals
    )


def test_assess_relevance_endpoint_dual_hash_staleness_and_provenance(db_session: Session) -> None:
    protein = _make_protein(db_session)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "hitCount": 1,
                "resultList": {
                    "result": [
                        {
                            "id": "3001",
                            "source": "MED",
                            "title": "Unrelated title initially",
                            "abstractText": "Minimal abstract.",
                            "pmcid": "PMC123456",
                            "isOpenAccess": "Y",
                            "inEPMC": "Y",
                            "keywordList": {"keyword": ["oncology"]},
                        }
                    ]
                },
            },
        )

    for client in _build_client(db_session, handler):
        # 1. Search does NOT auto-assess relevance
        s_resp = client.post("/api/v1/literature/search", json={"protein_id": protein.id})
        assert s_resp.status_code == 200
        original_snapshot_id = s_resp.json()["source_snapshot_id"]
        original_query = s_resp.json()["query_text"]

        list_unassessed = client.get(
            f"/api/v1/proteins/{protein.id}/publications?relevance_tier=unassessed"
        )
        assert list_unassessed.status_code == 200
        assert list_unassessed.json()["total"] == 1
        assert list_unassessed.json()["items"][0]["relevance_tier"] == "unassessed"

        # 2. First explicit assessment
        a1 = client.post(f"/api/v1/proteins/{protein.id}/publications/assess-relevance")
        assert a1.status_code == 200
        b1 = a1.json()
        assert b1["scoring_method"] == "deterministic_heuristic"
        assert b1["is_scientifically_validated"] is False
        assert b1["rule_version"] == RELEVANCE_RULE_VERSION
        assert b1["assessed_count"] == 1
        assert b1["skipped_count"] == 0
        assert b1["items"][0]["relevance_tier"] == "low"
        # First-discovery provenance untouched
        assert b1["items"][0]["query_text"] == original_query
        assert b1["items"][0]["source_snapshot_id"] == original_snapshot_id

        # 3. Second call without changes -> skipped (idempotent)
        a2 = client.post(f"/api/v1/proteins/{protein.id}/publications/assess-relevance")
        assert a2.json()["assessed_count"] == 0
        assert a2.json()["skipped_count"] == 1

        # 4. Publication metadata changes -> publication_metadata_hash triggers reassessment!
        pub = db_session.get(Publication, b1["items"][0]["publication_id"])
        assert pub is not None
        pub.title = "Crystal structure of P04637 (TP53) in Homo sapiens"
        db_session.commit()

        a3 = client.post(f"/api/v1/proteins/{protein.id}/publications/assess-relevance")
        assert a3.json()["assessed_count"] == 1
        assert a3.json()["items"][0]["relevance_tier"] == "high"
        assert a3.json()["items"][0]["query_text"] == original_query
        assert a3.json()["items"][0]["source_snapshot_id"] == original_snapshot_id

        # 5. Protein metadata changes -> protein_metadata_hash triggers reassessment!
        protein.organism = "Escherichia coli"
        db_session.commit()
        a4 = client.post(f"/api/v1/proteins/{protein.id}/publications/assess-relevance")
        assert a4.json()["assessed_count"] == 1
