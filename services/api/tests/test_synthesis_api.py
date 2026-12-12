"""BL-09 evidence-grounded synthesis tests (mocked providers, no live API)."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.providers.base import (
    AIProvider,
    AIProviderConfigurationError,
    AIProviderError,
    EvidenceCitation,
    StructuredFinding,
    StructuredResearchRequest,
    StructuredResearchResponse,
)
from app.ai.providers.mock_provider import MockAIProvider
from app.api.deps import get_ai_provider
from app.models.dossier import Dossier
from app.models.evidence import Evidence
from app.models.finding import Finding
from app.models.processing_run import ProcessingRun
from app.models.protein import Protein
from app.modules.synthesis.service import SynthesisService
from app.repositories.finding_repository import FindingRepository
from app.schemas.synthesis import SynthesisRequest


class StaticProvider(AIProvider):
    def __init__(self, response: StructuredResearchResponse) -> None:
        self._response = response
        self.model = "test-model"

    async def synthesize(
        self, request: StructuredResearchRequest
    ) -> StructuredResearchResponse:
        return self._response


class UnavailableProvider(AIProvider):
    model = "agnes-test"

    async def synthesize(self, request: StructuredResearchRequest) -> StructuredResearchResponse:
        raise AIProviderConfigurationError("not configured")


class FailingProvider(AIProvider):
    model = "agnes-test"

    async def synthesize(self, request: StructuredResearchRequest) -> StructuredResearchResponse:
        raise AIProviderError("upstream boom with secret=should-not-leak")


class TimeoutProvider(AIProvider):
    model = "agnes-test"

    async def synthesize(self, request: StructuredResearchRequest) -> StructuredResearchResponse:
        raise AIProviderError("request timeout after 30s")


class SecretUnavailableProvider(AIProvider):
    model = "agnes-test"

    async def synthesize(self, request: StructuredResearchRequest) -> StructuredResearchResponse:
        raise AIProviderConfigurationError(
            "missing credentials: api_key=sk-do-not-leak-123"
        )


class UnexpectedProvider(AIProvider):
    model = "agnes-test"

    async def synthesize(self, request: StructuredResearchRequest) -> StructuredResearchResponse:
        raise RuntimeError("transport exploded secret=should-not-leak")


def use_provider(client: TestClient, provider: AIProvider) -> None:
    client.app.dependency_overrides[get_ai_provider] = lambda: provider  # type: ignore[attr-defined]


def seed_protein_with_evidence(db: Session) -> tuple[Protein, Evidence]:
    protein = Protein(
        accession="SYN_0001",
        name="Synthesis Target",
        organism="Homo sapiens",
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


def response_with(
    *,
    evidence_id: str,
    quote: str,
    support: str | None = "unassessed",
    statement: str = "The construct was expressed in E. coli.",
) -> StructuredResearchResponse:
    return StructuredResearchResponse(
        provider="test",
        model="test-model",
        summary="Grounded summary.",
        cited_evidence_ids=[evidence_id],
        uncertainties=["Single source."],
        findings=[
            StructuredFinding(
                statement=statement,
                finding_type="expression_host",
                citations=[EvidenceCitation(evidence_id=evidence_id, quote=quote)],
                uncertainties=["Single source."],
                support_status=support,
            )
        ],
        research_question="Expression host?",
        limitations=["Only retrieved evidence was considered."],
        synthesis_version="test-v1",
    )


def test_mock_synthesis_is_persisted_and_findings_are_pending(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(client, MockAIProvider())
    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Was it expressed in E. coli?", "protein_id": protein.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "completed"
    assert body["review_required"] is True
    assert body["findings"]
    assert body["findings"][0]["finding_id"]
    assert body["findings"][0]["support_status"] == "unassessed"
    assert evidence.id in body["evidence_ids_used"]

    reviews = client.get("/api/v1/reviews?review_status=pending").json()
    assert reviews["total"] == len(body["findings"])


def test_provider_unavailable_is_reported_honestly(
    client: TestClient, db_session: Session
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    use_provider(client, UnavailableProvider())

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "AI_PROVIDER_UNAVAILABLE"

    run = db_session.scalars(
        select(ProcessingRun).where(ProcessingRun.run_type == "ai_synthesis")
    ).first()
    assert run is not None
    assert run.status == "failed"
    assert run.error_code == "AI_PROVIDER_UNAVAILABLE"


def test_provider_failure_does_not_leak_details(
    client: TestClient, db_session: Session
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    use_provider(client, FailingProvider())

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 502
    assert "secret" not in response.text
    assert response.json()["error"]["code"] == "AI_PROVIDER_ERROR"


def test_unknown_evidence_id_invalidates_output(
    client: TestClient, db_session: Session
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    use_provider(client, StaticProvider(response_with(evidence_id="invented-id", quote="anything")))

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    # The offending finding is dropped, never persisted.
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["findings"] == []
    assert db_session.scalars(select(Finding)).first() is None
    # The reduction is auditable in the run payload.
    run = _latest_synthesis_run(db_session)
    assert run is not None and run.output_payload is not None
    rejected = run.output_payload["rejected_findings"]
    assert len(rejected) == 1
    assert rejected[0]["reason"] == "unknown_evidence_id"
    assert rejected[0]["statement"] == "The construct was expressed in E. coli."
    # The UI is told why no findings are shown.
    assert any("rejected" in limitation.lower() for limitation in body["limitations"])


def test_non_verbatim_quote_invalidates_output(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(response_with(evidence_id=evidence.id, quote="not in excerpt")),
    )

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["findings"] == []
    assert db_session.scalars(select(Finding)).first() is None
    run = _latest_synthesis_run(db_session)
    assert run is not None and run.output_payload is not None
    rejected = run.output_payload["rejected_findings"]
    assert len(rejected) == 1
    assert rejected[0]["reason"] == "quote_not_found"
    assert rejected[0]["statement"] == "The construct was expressed in E. coli."


def test_valid_citations_are_accepted_and_persisted(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(response_with(evidence_id=evidence.id, quote="E. coli BL21(DE3)")),
    )

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["findings"][0]["citations"][0]["evidence_id"] == evidence.id
    assert body["provider"] == "test"

    fetched = client.get(f"/api/v1/synthesis/{body['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["summary"] == "Grounded summary."


def test_contradicting_support_status_is_preserved(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(
            response_with(
                evidence_id=evidence.id,
                quote="E. coli BL21(DE3)",
                support="contradicted",
            )
        ),
    )

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 200
    assert response.json()["findings"][0]["support_status"] == "contradicted"

    finding = db_session.scalars(select(Finding)).first()
    assert finding is not None
    assert finding.support_status == "contradicted"
    assert finding.review_status == "pending"


def test_unsupported_claim_must_be_marked_insufficient(
    client: TestClient, db_session: Session
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    unsupported = StructuredResearchResponse(
        provider="test",
        model="test-model",
        summary="Speculation.",
        findings=[StructuredFinding(statement="A claim with no evidence.", finding_type="claim")],
    )
    use_provider(client, StaticProvider(unsupported))
    rejected = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    # An uncited, unmarked claim is dropped rather than persisted.
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["findings"] == []
    assert db_session.scalars(select(Finding)).first() is None
    run = _latest_synthesis_run(db_session)
    assert run is not None and run.output_payload is not None
    assert run.output_payload["rejected_findings"][0]["reason"] == "no_citations"

    marked = StructuredResearchResponse(
        provider="test",
        model="test-model",
        summary="Honest uncertainty.",
        findings=[
            StructuredFinding(
                statement="A claim with no evidence.",
                finding_type="claim",
                support_status="insufficient",
            )
        ],
    )
    use_provider(client, StaticProvider(marked))
    accepted = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q2", "protein_id": protein.id},
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["findings"][0]["support_status"] == "insufficient"


def test_no_evidence_still_persists_an_honest_result(
    client: TestClient, db_session: Session
) -> None:
    protein = Protein(
        accession="SYN_NOEV",
        name="No Evidence Target",
        organism=None,
        sequence="MKTAYIAK",
        sequence_length=8,
        gene_names=[],
        annotations={},
        source="test_fixture",
    )
    db_session.add(protein)
    db_session.commit()

    use_provider(client, MockAIProvider())
    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Anything known?", "protein_id": protein.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["findings"] == []
    assert body["evidence_ids_used"] == []


def test_resynthesis_marks_prior_result_superseded_and_keeps_findings(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(response_with(evidence_id=evidence.id, quote="E. coli BL21(DE3)")),
    )

    # Same question on the same protein reuses the dossier: the second synthesis
    # supersedes the first rather than creating an unrelated scope.
    first = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q1", "protein_id": protein.id},
    ).json()
    second = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q1", "protein_id": protein.id},
    ).json()

    listing = client.get(f"/api/v1/synthesis?protein_id={protein.id}").json()
    by_id = {item["id"]: item for item in listing["items"]}
    assert by_id[second["id"]]["superseded_by"] is None
    assert by_id[first["id"]]["superseded_by"] == second["id"]

    findings = db_session.scalars(select(Finding)).all()
    assert len(findings) >= 2


def test_synthesis_findings_flow_into_review(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(response_with(evidence_id=evidence.id, quote="E. coli BL21(DE3)")),
    )

    body = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    ).json()
    finding_id = body["findings"][0]["finding_id"]

    decision = client.post(
        f"/api/v1/reviews/{finding_id}/decision",
        json={"decision": "approved", "reviewer": "Dr. C"},
    )
    assert decision.status_code == 200, decision.text
    assert decision.json()["review_status"] == "approved"

    # Re-synthesis must not overwrite the approved finding or its history.
    client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q2", "protein_id": protein.id},
    )
    still = client.get(f"/api/v1/reviews/{finding_id}").json()
    assert still["review_status"] == "approved"
    assert len(still["history"]) == 1


# ---------------------------------------------------------------------------
# FIX 3: unexpected failures cannot leave a run permanently RUNNING
# ---------------------------------------------------------------------------
def _latest_synthesis_run(db_session: Session) -> ProcessingRun | None:
    db_session.expire_all()
    return db_session.scalars(
        select(ProcessingRun)
        .where(ProcessingRun.run_type == "ai_synthesis")
        .order_by(ProcessingRun.created_at.desc())
    ).first()


def test_unexpected_provider_exception_marks_run_failed(
    client: TestClient, db_session: Session
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    use_provider(client, UnexpectedProvider())

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "AI_PROVIDER_ERROR"
    assert "should-not-leak" not in response.text

    run = _latest_synthesis_run(db_session)
    assert run is not None
    assert run.status == "failed"
    assert run.error_code == "AI_PROVIDER_ERROR"
    assert run.finished_at is not None


def test_persistence_failure_does_not_leave_run_running(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(response_with(evidence_id=evidence.id, quote="E. coli BL21(DE3)")),
    )

    def failing_create(*args: object, **kwargs: object) -> None:
        raise RuntimeError("database exploded secret=should-not-leak")

    monkeypatch.setattr(FindingRepository, "create", failing_create)

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "SYNTHESIS_ERROR"
    assert "should-not-leak" not in response.text

    run = _latest_synthesis_run(db_session)
    assert run is not None
    assert run.status == "failed"
    assert run.error_code == "SYNTHESIS_PERSISTENCE_ERROR"
    # Partial findings from the failed transaction are rolled back.
    assert db_session.scalars(select(Finding)).first() is None


def test_completion_failure_does_not_leave_run_running(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(response_with(evidence_id=evidence.id, quote="E. coli BL21(DE3)")),
    )

    def failing_complete(self: object, *args: object, **kwargs: object) -> None:
        raise RuntimeError("completion exploded secret=should-not-leak")

    monkeypatch.setattr(SynthesisService, "_complete", failing_complete)

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "SYNTHESIS_ERROR"
    assert "should-not-leak" not in response.text

    run = _latest_synthesis_run(db_session)
    assert run is not None
    assert run.status == "failed"
    assert run.error_code == "SYNTHESIS_PERSISTENCE_ERROR"


def test_failure_state_persistence_failure_preserves_original_error(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    use_provider(client, FailingProvider())

    original_commit = db_session.commit
    calls = {"count": 0}

    def flaky_commit() -> None:
        calls["count"] += 1
        if calls["count"] >= 2:
            raise RuntimeError("failure persistence secret=should-not-leak")
        original_commit()

    monkeypatch.setattr(db_session, "commit", flaky_commit)

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    # The original provider-failure mapping is preserved, not replaced by the
    # internal failure-persistence exception.
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "AI_PROVIDER_ERROR"
    assert "failure persistence secret" not in response.text


def test_timeout_mapping_is_preserved(client: TestClient, db_session: Session) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    use_provider(client, TimeoutProvider())

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 504
    assert response.json()["error"]["code"] == "AI_PROVIDER_TIMEOUT"

    run = _latest_synthesis_run(db_session)
    assert run is not None
    assert run.status == "failed"
    assert run.error_code == "AI_PROVIDER_TIMEOUT"


# ---------------------------------------------------------------------------
# FIX 5: provider detail never leaks through the unavailable error
# ---------------------------------------------------------------------------
def test_unavailable_error_does_not_leak_provider_detail(
    client: TestClient, db_session: Session
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    use_provider(client, SecretUnavailableProvider())

    response = client.post(
        "/api/v1/synthesis",
        json={"research_question": "Q", "protein_id": protein.id},
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "AI_PROVIDER_UNAVAILABLE"
    assert "sk-do-not-leak-123" not in response.text
    assert "api_key" not in response.text
    assert response.json()["error"]["message"] == "The AI provider is not configured."

    run = _latest_synthesis_run(db_session)
    assert run is not None
    assert run.status == "failed"
    assert run.error_code == "AI_PROVIDER_UNAVAILABLE"


# ---------------------------------------------------------------------------
# FIX 6: one dossier per (protein, research question)
# ---------------------------------------------------------------------------
def test_same_protein_question_reuses_a_single_dossier(
    client: TestClient, db_session: Session
) -> None:
    protein, evidence = seed_protein_with_evidence(db_session)
    use_provider(
        client,
        StaticProvider(response_with(evidence_id=evidence.id, quote="E. coli BL21(DE3)")),
    )

    for _ in range(2):
        response = client.post(
            "/api/v1/synthesis",
            json={"research_question": "Reuse question", "protein_id": protein.id},
        )
        assert response.status_code == 200, response.text

    assert db_session.scalar(select(func.count()).select_from(Dossier)) == 1


def test_dossier_unique_constraint_rejects_duplicate_pair(db_session: Session) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    db_session.add_all(
        [
            Dossier(protein_id=protein.id, research_question="Duplicate question"),
            Dossier(protein_id=protein.id, research_question="Duplicate question"),
        ]
    )
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_same_question_across_proteins_is_allowed(db_session: Session) -> None:
    first, _ = seed_protein_with_evidence(db_session)
    second = Protein(
        accession="SYN_0002",
        name="Second Synthesis Target",
        organism="Homo sapiens",
        sequence="MKTAYIAK",
        sequence_length=8,
        gene_names=[],
        annotations={},
        source="test_fixture",
    )
    db_session.add(second)
    db_session.flush()

    db_session.add_all(
        [
            Dossier(protein_id=first.id, research_question="Shared question"),
            Dossier(protein_id=second.id, research_question="Shared question"),
        ]
    )
    db_session.commit()

    assert db_session.scalar(select(func.count()).select_from(Dossier)) == 2


@pytest.mark.asyncio
async def test_dossier_creation_conflict_reuses_the_winner(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    protein, _ = seed_protein_with_evidence(db_session)
    winner = Dossier(protein_id=protein.id, research_question="Race question")
    db_session.add(winner)
    db_session.commit()

    service = SynthesisService(session=db_session, provider=MockAIProvider())
    original_lookup = service._dossiers.get_by_protein_and_question
    calls = {"count": 0}

    def racing_lookup(protein_id: str, research_question: str) -> Dossier | None:
        calls["count"] += 1
        if calls["count"] == 1:
            # Simulate losing the race: another request has not been observed
            # yet, so this call believes no dossier exists.
            return None
        return original_lookup(protein_id, research_question)

    monkeypatch.setattr(
        service._dossiers, "get_by_protein_and_question", racing_lookup
    )

    run = await service.synthesize(
        SynthesisRequest(research_question="Race question", protein_id=protein.id)
    )

    assert run.dossier_id == winner.id
    assert db_session.scalar(select(func.count()).select_from(Dossier)) == 1