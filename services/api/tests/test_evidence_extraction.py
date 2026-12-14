"""Comprehensive offline tests for LIT-3B deterministic extraction, provenance & deduplication."""

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.domain.enums import CoordinateSystem
from app.models.evidence import Evidence
from app.models.extraction import EvidenceSource, ExtractionRun
from app.models.protein import Protein
from app.models.protein_publication import ProteinPublication
from app.models.publication import Publication
from app.models.publication_full_text import (
    PublicationFullTextVersion,
    PublicationParagraph,
    PublicationSection,
)
from app.models.source_snapshot import SourceSnapshot
from app.pipelines.extraction.fingerprinting import compute_claim_fingerprint
from app.pipelines.extraction.span_verifier import SpanVerificationError, verify_paragraph_span
from app.repositories.extraction_repository import ExtractionRepository
from app.schemas.evidence import ConstructClaimPayload, MutationClaimPayload


def _seed_full_text_chain(
    db: Session,
    *,
    accession: str = "P04637",
    seq_len: int = 393,
    paragraphs: list[tuple[str, str, str]],
) -> tuple[Protein, Publication, PublicationFullTextVersion]:
    """Seed Protein -> ProteinPublication -> Publication -> FullTextVersion chain."""
    now = datetime.now(UTC)
    protein = Protein(
        accession=accession,
        name="Cellular tumor antigen p53",
        organism="Homo sapiens",
        sequence="M" * seq_len,
        sequence_length=seq_len,
        gene_names=["TP53"],
        annotations={},
        source="uniprot",
    )
    pub = Publication(
        external_id=f"europe_pmc:MED:{accession}",
        title="Experimental characterization of p53 constructs",
        authors=["Researcher A"],
        pmcid="PMC900001",
        is_open_access=True,
        in_epmc=True,
        keywords=[],
    )
    snap = SourceSnapshot(
        source_name="europe_pmc_fulltext",
        source_identifier="pmcid:PMC900001",
        retrieved_at=now,
        content_hash="abc123",
        payload={"raw_xml": "<article/>"},
    )
    db.add_all([protein, pub, snap])
    db.flush()

    link = ProteinPublication(
        protein_id=protein.id,
        publication_id=pub.id,
        source_name="europe_pmc",
        query_text=f"({accession})",
        source_snapshot_id=snap.id,
        retrieved_at=now,
    )
    ft_ver = PublicationFullTextVersion(
        publication_id=pub.id,
        version_number=1,
        source_snapshot_id=snap.id,
        pmcid="PMC900001",
        source_name="europe_pmc_fulltext",
        content_hash="abc123",
        parser_version="jats.v1",
        tables=[],
        figures=[],
        references=[],
        retrieved_at=now,
    )
    db.add_all([link, ft_ver])
    db.flush()

    char_pos = 0
    for idx, (sec_type, heading, text) in enumerate(paragraphs):
        sec = PublicationSection(
            full_text_version_id=ft_ver.id,
            parent_section_id=None,
            section_index=idx,
            section_path=str(idx + 1),
            heading=heading,
            section_type=sec_type,
        )
        db.add(sec)
        db.flush()
        start = char_pos
        end = start + len(text)
        char_pos = end + 1
        para = PublicationParagraph(
            full_text_version_id=ft_ver.id,
            section_id=sec.id,
            section_paragraph_index=0,
            document_paragraph_index=idx,
            paragraph_key=f"s{idx + 1}:p0",
            text=text,
            char_start=start,
            char_end=end,
            xref_rids=[],
        )
        db.add(para)

    db.commit()
    return protein, pub, ft_ver


def test_typed_claim_schema_validation_and_span_verifier() -> None:
    # Invalid residue boundaries & missing coordinate_system rejected
    with pytest.raises(ValidationError):
        ConstructClaimPayload(
            start_residue=0,
            end_residue=100,
            coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
            original_text="res 0-100",
        )
    with pytest.raises(ValidationError):
        ConstructClaimPayload(
            start_residue=100,
            end_residue=50,
            coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
            original_text="res 100-50",
        )
    with pytest.raises(ValidationError):
        ConstructClaimPayload(
            start_residue=25, end_residue=310, coordinate_system=None, original_text="res 25-310"
        )
    with pytest.raises(ValidationError):
        MutationClaimPayload(
            wild_type="R",
            position=175,
            mutant="R",
            coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
            original_text="R175R",
        )

    # Span verifier rejects invalid offsets and non-verbatim text
    with pytest.raises(SpanVerificationError):
        verify_paragraph_span(
            paragraph_text="Hello world", quote_text="", quote_char_start=0, quote_char_end=5
        )
    with pytest.raises(SpanVerificationError):
        verify_paragraph_span(
            paragraph_text="Hello world", quote_text="Hello", quote_char_start=-1, quote_char_end=5
        )
    with pytest.raises(SpanVerificationError):
        verify_paragraph_span(
            paragraph_text="Hello world", quote_text="Hello", quote_char_start=5, quote_char_end=5
        )
    with pytest.raises(SpanVerificationError):
        verify_paragraph_span(
            paragraph_text="Hello world",
            quote_text="Paraphrased",
            quote_char_start=0,
            quote_char_end=5,
        )


def test_deterministic_extraction_categories_warnings_abstention_and_dedup(
    client: TestClient, db_session: Session
) -> None:
    protein, pub, ft_ver = _seed_full_text_chain(
        db_session,
        accession="P04637",
        seq_len=393,
        paragraphs=[
            (
                "methods",
                "Constructs and Expression",
                (
                    "The P04637 construct spanning residues 25-410 with an N-terminal 6xHis tag "
                    "was expressed in E. coli BL21(DE3) at 18°C with 0.5 mM IPTG for 16 h. "
                    "Site-directed mutagenesis introduced the R175H substitution in P04637."
                ),
            ),
            (
                "results",
                "Confirmation",
                (
                    "Expression in Escherichia coli BL21(DE3) confirmed soluble yield. "
                    "In a separate test, wild-type was grown at 18°C whereas "
                    "mutant was grown at 37°C."
                ),
            ),
            (
                "discussion",
                "Discussion (excluded by default section filter)",
                "HEK293 cells were discussed in prior literature.",
            ),
        ],
    )

    resp = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods", "results", "abstract"]},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["run"]["status"] == "completed"
    assert body["run"]["extractor_type"] == "deterministic_rule"
    assert body["run"]["input_paragraph_count"] == 2  # discussion excluded
    assert body["claims_created"] >= 5

    categories = {item["claim_category"] for item in body["items"]}
    assert categories == {"construct", "mutation", "expression_host", "experimental_condition"}

    # Construct > canonical seq_len (410 > 393): preserved verbatim with validation_warning
    construct = next(i for i in body["items"] if i["claim_category"] == "construct")
    assert construct["structured_payload"]["start_residue"] == 25
    assert construct["structured_payload"]["end_residue"] == 410
    assert construct["structured_payload"]["coordinate_system"] == "uniprot_canonical"
    assert "His6" in construct["structured_payload"]["tags"]
    assert len(construct["structured_payload"]["validation_warnings"]) == 1

    # Ambiguous multi-construct temperature contrast in Results MUST abstain
    temps = [
        i
        for i in body["items"]
        if i["claim_category"] == "experimental_condition"
        and i["structured_payload"]["condition_type"] == "temperature"
    ]
    assert len(temps) == 1
    assert temps[0]["structured_payload"]["value"] == 18.0

    # E. coli BL21(DE3) (Methods) & Escherichia coli BL21(DE3) (Results) deduplicated to 1 Evidence
    # with 2 attached EvidenceSource spans!
    hosts = [i for i in body["items"] if i["claim_category"] == "expression_host"]
    assert len(hosts) == 1
    host_detail = client.get(f"/api/v1/evidence/{hosts[0]['id']}").json()
    assert len(host_detail["sources"]) == 2
    assert {s["section_type"] for s in host_detail["sources"]} == {"methods", "results"}

    # Rerun creates a NEW ExtractionRun, reuses all existing Evidence, attaches 0 duplicate spans
    resp2 = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods", "results", "abstract"]},
    )
    assert resp2.status_code == 200
    b2 = resp2.json()
    assert b2["run"]["id"] != body["run"]["id"]
    assert b2["claims_created"] == 0
    assert b2["claims_reused"] >= 5
    assert b2["sources_attached"] == 0

    runs_resp = client.get(f"/api/v1/proteins/{protein.id}/extraction-runs")
    assert runs_resp.status_code == 200
    assert runs_resp.json()["total"] == 2


def test_fingerprint_distinguishes_temperatures_and_coordinate_systems() -> None:
    fp_18 = compute_claim_fingerprint(
        entity_type="protein",
        entity_id="p1",
        claim_category="experimental_condition",
        assertion_mode="explicit",
        structured_payload={
            "condition_type": "temperature",
            "value": 18.0,
            "unit": "C",
            "original_text": "18°C",
        },
    )
    fp_37 = compute_claim_fingerprint(
        entity_type="protein",
        entity_id="p1",
        claim_category="experimental_condition",
        assertion_mode="explicit",
        structured_payload={
            "condition_type": "temperature",
            "value": 37.0,
            "unit": "C",
            "original_text": "37°C",
        },
    )
    assert fp_18 != fp_37

    fp_uniprot = compute_claim_fingerprint(
        entity_type="protein",
        entity_id="p1",
        claim_category="construct",
        assertion_mode="explicit",
        structured_payload={
            "start_residue": 25,
            "end_residue": 310,
            "coordinate_system": "uniprot_canonical",
            "original_text": "25-310",
        },
    )
    fp_construct = compute_claim_fingerprint(
        entity_type="protein",
        entity_id="p1",
        claim_category="construct",
        assertion_mode="explicit",
        structured_payload={
            "start_residue": 25,
            "end_residue": 310,
            "coordinate_system": "construct_relative",
            "original_text": "25-310",
        },
    )
    assert fp_uniprot != fp_construct


def test_failed_extraction_run_rolls_back_claims_and_preserves_failed_run(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    protein, pub, _ = _seed_full_text_chain(
        db_session,
        accession="P77777",
        paragraphs=[("methods", "Methods", "Expressed in E. coli BL21(DE3) at 18°C.")],
    )
    from app.modules.evidence.service import ExtractionService
    from app.repositories.extraction_repository import ExtractionRepository as ExtRepo

    def boom(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("simulated source persistence error")

    monkeypatch.setattr(ExtRepo, "attach_source", boom)

    svc = ExtractionService(db_session)
    with pytest.raises(RuntimeError, match="simulated source persistence error"):
        svc.extract_for_protein_publication(protein_id=protein.id, publication_id=pub.id)

    # Zero partial claims or sources persisted; failed ExtractionRun preserved
    assert db_session.scalar(select(func.count()).select_from(Evidence)) == 0
    assert db_session.scalar(select(func.count()).select_from(EvidenceSource)) == 0
    runs = db_session.scalars(select(ExtractionRun)).all()
    assert len(runs) == 1
    assert runs[0].status == "failed"
    assert runs[0].error_code == "RuntimeError"

    # Terminal run cannot be modified
    repo = ExtractionRepository(db_session)
    with pytest.raises(ValueError, match="immutable|Cannot transition"):
        repo.complete_run(runs[0], claims_created=1, claims_reused=0)


def test_legacy_evidence_rows_remain_valid_on_list_and_detail(
    client: TestClient, db_session: Session
) -> None:
    legacy = Evidence(
        entity_type="protein",
        entity_id="legacy-protein-id",
        evidence_type="literature_claim",
        extracted_claim="Legacy unmigrated claim",
        source_excerpt="Legacy quote",
        confidence=0.9,
        verification_status="unverified",
        provenance={"legacy": True},
    )
    db_session.add(legacy)
    db_session.commit()
    db_session.refresh(legacy)

    list_resp = client.get("/api/v1/evidence?entity_type=protein&entity_id=legacy-protein-id")
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 1

    detail_resp = client.get(f"/api/v1/evidence/{legacy.id}")
    assert detail_resp.status_code == 200
    d = detail_resp.json()
    assert d["extracted_claim"] == "Legacy unmigrated claim"
    assert d["sources"] == []
    assert d["review_history"] == []


def test_construct_tag_isolation_and_multi_range_sentence_abstention(
    client: TestClient, db_session: Session
) -> None:
    protein, pub, _ = _seed_full_text_chain(
        db_session,
        accession="P12345",
        seq_len=400,
        paragraphs=[
            (
                "methods",
                "Separate sentences and multi-range sentence",
                (
                    "Construct A spanning P12345 residues 1-100 was cloned with a GST tag. "
                    "Construct B spanning P12345 residues 101-300 was cloned with a His6 tag. "
                    "In a single sentence, P12345 residues 10-50 and residues 60-90 were "
                    "expressed using GST and MBP tags. "
                    "Construct C spanning P12345 residues 200-350 was cloned without tags. "
                    "Construct D spanning P12345 residues 50-150 was cloned with an MBP tag. "
                    "Construct E spanning P12345 residues 250-380 was expressed directly."
                ),
            )
        ],
    )

    resp = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods"]},
    )
    assert resp.status_code == 200
    constructs = [
        item["structured_payload"]
        for item in resp.json()["items"]
        if item["claim_category"] == "construct"
    ]
    by_range = {(c["start_residue"], c["end_residue"]): c for c in constructs}

    # 1. Two constructs in separate sentences keep their own distinct tags
    assert by_range[(1, 100)]["tags"] == ["GST"]
    assert by_range[(101, 300)]["tags"] == ["His6"]
    # 2. Two ranges + two tags in one sentence -> abstains from guessing tag assignments
    assert by_range[(10, 50)]["tags"] == []
    assert by_range[(60, 90)]["tags"] == []
    # 3. Single construct with one tag
    assert by_range[(50, 150)]["tags"] == ["MBP"]
    # 4. Construct with no explicitly stated tag
    assert by_range[(250, 380)]["tags"] == []


def test_background_and_negated_mentions_abstain_with_positive_controls(
    client: TestClient, db_session: Session
) -> None:
    protein, pub, _ = _seed_full_text_chain(
        db_session,
        accession="P23456",
        seq_len=400,
        paragraphs=[
            (
                "methods",
                "Negated and background controls",
                (
                    "Unlike GST-tagged constructs reported previously, our untagged fragment "
                    "was purified by ion exchange. "
                    "Although R175H in P23456 was previously reported, we studied wild-type only. "
                    "The construct was not expressed with a His6 tag. "
                    "Site-directed mutagenesis introduced the E45K substitution in P23456. "
                    "The purified construct was cloned with a FLAG tag."
                ),
            )
        ],
    )

    resp = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods"]},
    )
    assert resp.status_code == 200
    items = resp.json()["items"]

    mutations = [i["structured_payload"] for i in items if i["claim_category"] == "mutation"]
    # R175H abstained; E45K positive control extracted
    assert len(mutations) == 1
    assert mutations[0]["wild_type"] == "E"
    assert mutations[0]["position"] == 45
    assert mutations[0]["mutant"] == "K"

    constructs = [i["structured_payload"] for i in items if i["claim_category"] == "construct"]
    all_tags = {t for c in constructs for t in c["tags"]}
    # GST & His6 abstained; FLAG positive control extracted
    assert "GST" not in all_tags
    assert "His6" not in all_tags
    assert "FLAG" in all_tags


def test_unstated_coordinate_system_abstains(
    client: TestClient, db_session: Session
) -> None:
    protein, pub, _ = _seed_full_text_chain(
        db_session,
        accession="P34567",
        seq_len=300,
        paragraphs=[
            (
                "methods",
                "No coordinate frame",
                "The truncated construct spanning residues 25-200 was cloned and expressed.",
            )
        ],
    )
    resp = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods"]},
    )
    assert resp.status_code == 200
    assert resp.json()["claims_created"] == 0
    assert resp.json()["items"] == []


def test_unit_normalization_micromolar_and_millimolar_fingerprints() -> None:
    fps_um = [
        compute_claim_fingerprint(
            entity_type="protein",
            entity_id="p1",
            claim_category="experimental_condition",
            assertion_mode="explicit",
            structured_payload={
                "condition_type": "iptg_induction",
                "value": 500.0,
                "unit": unit_variant,
                "original_text": f"500 {unit_variant} IPTG",
            },
        )
        for unit_variant in ("uM", "µM", "μM", "um")
    ]
    assert len(set(fps_um)) == 1

    fp_mm = compute_claim_fingerprint(
        entity_type="protein",
        entity_id="p1",
        claim_category="experimental_condition",
        assertion_mode="explicit",
        structured_payload={
            "condition_type": "iptg_induction",
            "value": 500.0,
            "unit": "mM",
            "original_text": "500 mM IPTG",
        },
    )
    assert fp_mm != fps_um[0]


def test_researcher_correction_preserved_across_extraction_rerun(
    client: TestClient, db_session: Session
) -> None:
    protein, pub, _ = _seed_full_text_chain(
        db_session,
        accession="P45678",
        seq_len=393,
        paragraphs=[
            (
                "methods",
                "Construct",
                "The P45678 construct spanning residues 25-310 was cloned with a His6 tag.",
            )
        ],
    )
    r1 = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods"]},
    )
    assert r1.status_code == 200
    ev_id = r1.json()["items"][0]["id"]

    # Researcher verifies and adds corrected_payload
    rev = client.post(
        f"/api/v1/evidence/{ev_id}/review",
        json={
            "expected_version": 0,
            "decision": "verified",
            "reviewer": "Dr. Curator",
            "corrected_payload": {
                "construct_name": "P45678_25_315",
                "start_residue": 25,
                "end_residue": 315,
                "coordinate_system": "uniprot_canonical",
                "tags": ["His6"],
                "deletions": [],
                "original_text": "residues 25-310",
                "validation_warnings": [],
            },
        },
    )
    assert rev.status_code == 200

    # Rerun extraction -> MUST reuse Evidence and MUST NOT overwrite corrected_payload
    r2 = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods"]},
    )
    assert r2.status_code == 200
    assert r2.json()["claims_created"] == 0
    assert r2.json()["claims_reused"] == 1

    detail = client.get(f"/api/v1/evidence/{ev_id}").json()
    assert detail["structured_payload"]["end_residue"] == 310
    assert detail["corrected_payload"]["end_residue"] == 315
    assert detail["verification_status"] == "verified"
    assert detail["version"] == 1
    assert len(detail["review_history"]) == 1


def test_lit3c_evidence_filters_source_count_paragraph_text_and_summary(
    client: TestClient, db_session: Session
) -> None:
    """LIT-3C contract: paragraph_text, claim_category/verification_status filters, summary."""
    paragraph_text = (
        "The P56789 construct spanning residues 10-200 was cloned with a His6 tag and "
        "expressed in E. coli BL21(DE3) at 18 °C for 16 h with 0.5 mM IPTG."
    )
    protein, pub, _ = _seed_full_text_chain(
        db_session,
        accession="P56789",
        seq_len=393,
        paragraphs=[("methods", "Expression", paragraph_text)],
    )
    extract_resp = client.post(
        f"/api/v1/proteins/{protein.id}/publications/{pub.id}/extract-evidence",
        json={"selected_section_types": ["methods"]},
    )
    assert extract_resp.status_code == 200
    items = extract_resp.json()["items"]
    assert len(items) >= 3

    # Verify detail includes exact paragraph_text matching quote offsets
    first_id = items[0]["id"]
    detail_resp = client.get(f"/api/v1/evidence/{first_id}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["source_count"] == len(detail["sources"]) >= 1
    src = detail["sources"][0]
    assert src["paragraph_text"] == paragraph_text
    assert (
        src["paragraph_text"][src["quote_char_start"] : src["quote_char_end"]]
        == src["quote_text"]
    )

    # Mark first claim verified
    rev_resp = client.post(
        f"/api/v1/evidence/{first_id}/review",
        json={"expected_version": 0, "decision": "verified", "reviewer": "Dr. UI"},
    )
    assert rev_resp.status_code == 200

    # Filter list by verification_status=verified
    verified_list = client.get(
        "/api/v1/evidence",
        params={
            "entity_type": "protein",
            "entity_id": protein.id,
            "verification_status": "verified",
        },
    )
    assert verified_list.status_code == 200
    verified_data = verified_list.json()
    assert verified_data["total"] == 1
    assert verified_data["items"][0]["id"] == first_id
    assert verified_data["items"][0]["source_count"] >= 1

    # Filter list by claim_category=construct
    construct_list = client.get(
        "/api/v1/evidence",
        params={
            "entity_type": "protein",
            "entity_id": protein.id,
            "claim_category": "construct",
        },
    )
    assert construct_list.status_code == 200
    assert construct_list.json()["total"] == 1
    assert all(i["claim_category"] == "construct" for i in construct_list.json()["items"])

    # Summary aggregates across entire protein dataset (independent of pagination)
    summary_resp = client.get(
        "/api/v1/evidence/summary",
        params={"entity_type": "protein", "entity_id": protein.id},
    )
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["entity_type"] == "protein"
    assert summary["entity_id"] == protein.id
    assert summary["total"] == len(items)
    assert summary["by_verification_status"]["verified"] == 1
    assert summary["by_verification_status"]["unverified"] == len(items) - 1
    assert summary["by_verification_status"]["rejected"] == 0
    assert summary["by_verification_status"]["disputed"] == 0
    assert summary["by_claim_category"]["construct"] == 1
    assert summary["by_claim_category"]["expression_host"] >= 1
    assert summary["by_claim_category"]["other"] == 0

    # Add an 'other' claim_category record and verify summary counts it accurately
    other_ev = Evidence(
        entity_type="protein",
        entity_id=protein.id,
        publication_id=pub.id,
        evidence_type="other",
        claim_category="other",
        extracted_claim="Auxiliary buffer observation.",
        verification_status="unverified",
        provenance={},
    )
    db_session.add(other_ev)
    db_session.commit()

    summary_with_other = client.get(
        "/api/v1/evidence/summary",
        params={"entity_type": "protein", "entity_id": protein.id},
    ).json()
    assert summary_with_other["total"] == len(items) + 1
    assert summary_with_other["by_claim_category"]["other"] == 1

    # Unsupported entity_type rejected with 422
    bad_resp = client.get(
        "/api/v1/evidence/summary",
        params={"entity_type": "unknown", "entity_id": protein.id},
    )
    assert bad_resp.status_code == 422
