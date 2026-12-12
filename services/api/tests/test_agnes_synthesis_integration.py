"""End-to-end Agnes -> synthesis service wiring (offline, MockTransport).

Proves the provider's ``PROMPT_VERSION`` and token usage reach the persisted
``ProcessingRun`` and that whitespace-different quotes survive validation.
"""

from __future__ import annotations

import json

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.agnes_provider import AgnesProvider
from app.api.deps import get_ai_provider
from app.models.evidence import Evidence
from app.models.processing_run import ProcessingRun
from app.models.protein import Protein


def seed_protein_with_evidence(db: Session) -> tuple[Protein, Evidence]:
    protein = Protein(
        accession="AGNES_0001",
        name="Agnes Integration Target",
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
        source_excerpt="Expressed in E. coli BL21(DE3).",
        verification_status="unverified",
        provenance={"source_name": "europe_pmc"},
    )
    db.add(evidence)
    db.commit()
    return protein, evidence


def test_agnes_synthesis_persists_version_usage_and_grounded_findings(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)

    content = json.dumps(
        {
            "summary": "Grounded summary.",
            "uncertainties": ["single source"],
            "findings": [
                {
                    "statement": "The construct was expressed in E. coli.",
                    "finding_type": "expression_host",
                    "citations": [
                        {
                            "evidence_id": evidence.id,
                            "quote": "Expressed   in E. coli\nBL21(DE3).",
                        }
                    ],
                    "uncertainties": [],
                }
            ],
        }
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"role": "assistant", "content": content}}],
                "usage": {
                    "prompt_tokens": 12,
                    "completion_tokens": 6,
                    "total_tokens": 18,
                },
            },
        )

    async def fake_sleep(_seconds: float) -> None:  # pragma: no cover - no retry here
        return None

    provider = AgnesProvider(
        model="agnes-3.0-flash",
        api_base_url="https://agnes.test/v1",
        api_key="integration-test-key",
        timeout_seconds=5.0,
        transport=httpx.MockTransport(handler),
        sleep=fake_sleep,
    )
    client.app.dependency_overrides[get_ai_provider] = lambda: provider  # type: ignore[attr-defined]

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Host?", "protein_id": protein.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["provider"] == "agnes"
    assert body["prompt_version"] == "synthesis-v1"
    assert len(body["findings"]) == 1

    db_session.expire_all()
    run = db_session.scalars(
        select(ProcessingRun)
        .where(ProcessingRun.run_type == "ai_synthesis")
        .order_by(ProcessingRun.created_at.desc())
    ).first()
    assert run is not None
    assert run.status == "completed"
    assert run.model_name == "agnes-3.0-flash"
    assert run.prompt_version == "synthesis-v1"
    assert run.prompt_tokens == 12
    assert run.completion_tokens == 6
    assert run.total_tokens == 18
    assert run.latency_ms is not None
    assert run.output_payload is not None
    assert run.output_payload["rejected_findings"] == []