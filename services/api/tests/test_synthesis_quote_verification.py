"""Deterministic quote verification for grounded synthesis (Stage 2).

Invalid citations drop only the offending finding; valid findings in the same
response are still persisted. Quotes that differ only in whitespace are
accepted. Every reduction is recorded on the run for auditability.
"""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import (
    AIProvider,
    EvidenceCitation,
    StructuredFinding,
    StructuredResearchRequest,
    StructuredResearchResponse,
)
from app.api.deps import get_ai_provider
from app.models.evidence import Evidence
from app.models.finding import Finding
from app.models.processing_run import ProcessingRun
from app.models.protein import Protein

EXCERPT = "Expressed in E. coli BL21(DE3)."


class StaticProvider(AIProvider):
    def __init__(self, response: StructuredResearchResponse) -> None:
        self._response = response
        self.model = "test-model"

    async def synthesize(
        self, request: StructuredResearchRequest
    ) -> StructuredResearchResponse:
        return self._response


def seed_protein_with_evidence(db: Session) -> tuple[Protein, Evidence]:
    protein = Protein(
        accession="QUOTE_0001",
        name="Quote Verification Target",
        organism="Escherichia coli",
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
        source_excerpt=EXCERPT,
        verification_status="unverified",
        provenance={"source_name": "europe_pmc"},
    )
    db.add(evidence)
    db.commit()
    return protein, evidence


def use_provider(client: TestClient, provider: AIProvider) -> None:
    client.app.dependency_overrides[get_ai_provider] = lambda: provider  # type: ignore[attr-defined]


def latest_run(db: Session) -> ProcessingRun:
    db.expire_all()
    run = db.scalars(
        select(ProcessingRun)
        .where(ProcessingRun.run_type == "ai_synthesis")
        .order_by(ProcessingRun.created_at.desc())
    ).first()
    assert run is not None and run.output_payload is not None
    return run


def multi_finding_response(
    *,
    valid_id: str,
    valid_quote: str,
    invalid_id: str,
) -> StructuredResearchResponse:
    return StructuredResearchResponse(
        provider="test",
        model="test-model",
        summary="Summary.",
        cited_evidence_ids=[valid_id, invalid_id],
        findings=[
            StructuredFinding(
                statement="Valid finding.",
                finding_type="expression_host",
                citations=[EvidenceCitation(evidence_id=valid_id, quote=valid_quote)],
            ),
            StructuredFinding(
                statement="Invalid finding.",
                finding_type="expression_host",
                citations=[EvidenceCitation(evidence_id=invalid_id, quote="whatever")],
            ),
        ],
    )


def test_invalid_finding_is_dropped_while_valid_finding_is_persisted(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(
            multi_finding_response(
                valid_id=evidence.id,
                valid_quote="E. coli BL21(DE3)",
                invalid_id="invented-id",
            )
        ),
    )

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Host?", "protein_id": protein.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()

    # Only the valid finding survives and is persisted.
    assert len(body["findings"]) == 1
    assert body["findings"][0]["statement"] == "Valid finding."
    persisted = db_session.scalars(select(Finding)).all()
    assert len(persisted) == 1
    assert persisted[0].statement == "Valid finding."
    assert persisted[0].review_status == "pending"

    # The dropped finding is recorded with its reason and original statement.
    rejected = latest_run(db_session).output_payload["rejected_findings"]
    assert len(rejected) == 1
    assert rejected[0]["reason"] == "unknown_evidence_id"
    assert rejected[0]["statement"] == "Invalid finding."
    # The derived citation list only references retained findings.
    assert body["cited_evidence_ids"] == [evidence.id]


def test_quote_differing_only_in_whitespace_is_accepted(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    whitespace_quote = "Expressed   in E. coli\nBL21(DE3)."
    response_model = StructuredResearchResponse(
        provider="test",
        model="test-model",
        summary="Summary.",
        cited_evidence_ids=[evidence.id],
        findings=[
            StructuredFinding(
                statement="Whitespace-equivalent quote.",
                finding_type="expression_host",
                citations=[
                    EvidenceCitation(evidence_id=evidence.id, quote=whitespace_quote)
                ],
            )
        ],
    )
    use_provider(client, StaticProvider(response_model))

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Host?", "protein_id": protein.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["findings"]) == 1
    assert db_session.scalars(select(Finding)).first() is not None
    assert latest_run(db_session).output_payload["rejected_findings"] == []