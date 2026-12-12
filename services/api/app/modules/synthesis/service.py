"""Evidence-grounded AI synthesis orchestration (P2 + P3, BL-09).

The service reuses the existing AI provider abstraction and evidence model. It
retrieves real persisted evidence, builds a bounded context, calls the configured
provider, and validates every citation against the *supplied* evidence set. An
unknown evidence id or a non-verbatim quote invalidates the output — it is never
silently repaired.

Synthesis results are persisted as ``ProcessingRun`` rows (run_type
``ai_synthesis``). AI findings are also written as ``Finding`` rows that begin
``pending`` / ``unassessed`` so a researcher must review them through BL-11.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.providers.agnes_provider import PROMPT_VERSION
from app.ai.providers.base import (
    AIProvider,
    AIProviderConfigurationError,
    AIProviderError,
    EvidenceContextItem,
    StructuredFinding,
    StructuredResearchRequest,
    StructuredResearchResponse,
)
from app.core.exceptions import (
    AIProviderFailedError,
    AIProviderUnavailableError,
    NotFoundError,
    SynthesisExecutionError,
)
from app.domain.enums import ReviewStatus, RunStatus, SupportStatus
from app.models.dossier import Dossier
from app.models.evidence import Evidence
from app.models.processing_run import ProcessingRun
from app.repositories.dossier_repository import DossierRepository
from app.repositories.evidence_repository import EvidenceRepository
from app.repositories.finding_repository import FindingRepository
from app.repositories.processing_run_repository import ProcessingRunRepository
from app.repositories.protein_repository import ProteinRepository
from app.schemas.synthesis import SynthesisRead, SynthesisRequest

__all__ = [
    "ALL_FINDINGS_REJECTED_LIMITATION",
    "SYNTHESIS_PROMPT_VERSION",
    "SYNTHESIS_RUN_TYPE",
    "SYNTHESIS_VERSION",
    "SynthesisService",
    "synthesis_to_read",
]

SYNTHESIS_RUN_TYPE = "ai_synthesis"
#: Bumped whenever the synthesis prompt/validation contract changes. Single
#: source of truth is the provider's ``PROMPT_VERSION``.
SYNTHESIS_PROMPT_VERSION = PROMPT_VERSION
SYNTHESIS_VERSION = "synthesis-v1"

#: Exposed on the response when every provider finding is dropped so the UI can
#: explain why no findings are shown.
ALL_FINDINGS_REJECTED_LIMITATION = (
    "All AI findings were rejected because they cited evidence that was not "
    "supplied or quoted it non-verbatim; no findings are available for review."
)

#: The evidence context is deliberately bounded so the prompt stays small and
#: deterministic in shape.
MAX_EVIDENCE_ITEMS = 50

#: Client-facing messages. Provider/implementation detail is never surfaced.
GENERIC_PROVIDER_FAILURE = "The AI provider failed to complete the synthesis."
GENERIC_SYNTHESIS_FAILURE = "The synthesis could not be completed."

logger = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC)


def _excerpt(evidence: Evidence) -> str:
    """The verbatim excerpt supplied to the model (never fabricated)."""
    return evidence.source_excerpt or evidence.extracted_claim


def _evidence_fingerprint(evidence_rows: list[Evidence]) -> str:
    """A stable fingerprint of the evidence set (ids + excerpt content)."""
    parts = []
    for evidence in sorted(evidence_rows, key=lambda row: row.id):
        digest = hashlib.sha256(_excerpt(evidence).encode("utf-8")).hexdigest()
        parts.append(f"{evidence.id}:{digest}")
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


class SynthesisService:
    """Coordinates evidence retrieval, grounded synthesis, validation and review."""

    def __init__(self, session: Session, provider: AIProvider) -> None:
        self._session = session
        self._provider = provider
        self._runs = ProcessingRunRepository(session)
        self._dossiers = DossierRepository(session)
        self._evidence = EvidenceRepository(session)
        self._findings = FindingRepository(session)
        self._proteins = ProteinRepository(session)

    @property
    def provider_model(self) -> str | None:
        return getattr(self._provider, "model", None)

    async def synthesize(self, request: SynthesisRequest) -> ProcessingRun:
        dossier, protein_id, evidence_rows = self._resolve_scope(request)
        evidence_rows = evidence_rows[:MAX_EVIDENCE_ITEMS]

        context = [
            EvidenceContextItem(
                evidence_id=evidence.id,
                publication_id=evidence.publication_id,
                excerpt=_excerpt(evidence),
                metadata={
                    "evidence_type": evidence.evidence_type,
                    "verification_status": evidence.verification_status,
                },
            )
            for evidence in evidence_rows
        ]
        supplied = {item.evidence_id: item.excerpt for item in context}

        input_payload: dict[str, Any] = {
            "research_question": request.research_question,
            "dossier_id": dossier.id,
            "protein_id": protein_id,
            "evidence_ids": [item.evidence_id for item in context],
            "submitted_by": request.submitted_by,
        }

        run = self._runs.create(
            run_type=SYNTHESIS_RUN_TYPE,
            dossier_id=dossier.id,
            input_payload=input_payload,
            model_name=self.provider_model,
            prompt_version=SYNTHESIS_PROMPT_VERSION,
            algorithm_version=SYNTHESIS_VERSION,
        )
        started_at = _now()
        run.status = RunStatus.RUNNING.value
        run.started_at = started_at
        self._session.commit()

        provider_request = StructuredResearchRequest(
            task="research_copilot_synthesis",
            question=request.research_question,
            evidence_context=context,
            output_schema_name="research_copilot_response",
        )

        try:
            response = await self._provider.synthesize(provider_request)
        except AIProviderConfigurationError as exc:
            # Never expose provider/configuration detail (which may include
            # credentials or endpoints) to the client.
            logger.warning(
                "AI provider unavailable for synthesis run %s (%s)",
                run.id,
                type(exc).__name__,
            )
            self._fail(run, "AI_PROVIDER_UNAVAILABLE", "The AI provider is not configured.")
            raise AIProviderUnavailableError("The AI provider is not configured.") from exc
        except AIProviderError as exc:
            timeout = "timeout" in str(exc).lower()
            self._fail(
                run,
                "AI_PROVIDER_TIMEOUT" if timeout else "AI_PROVIDER_ERROR",
                GENERIC_PROVIDER_FAILURE,
            )
            raise AIProviderFailedError(GENERIC_PROVIDER_FAILURE, timeout=timeout) from exc
        except Exception as exc:
            # Unexpected transport/implementation failures must never leave the
            # run ``running``. They are reported as a provider failure without
            # leaking internal detail.
            logger.warning(
                "AI provider raised unexpected %s for synthesis run %s",
                type(exc).__name__,
                run.id,
            )
            self._fail(run, "AI_PROVIDER_ERROR", GENERIC_PROVIDER_FAILURE)
            raise AIProviderFailedError(GENERIC_PROVIDER_FAILURE) from exc

        try:
            accepted_findings, rejected_findings = self._partition_findings(
                response, supplied
            )
        except Exception as exc:
            self._fail(run, "SYNTHESIS_VALIDATION_ERROR", GENERIC_SYNTHESIS_FAILURE)
            logger.warning(
                "Synthesis validation failed unexpectedly for run %s (%s)",
                run.id,
                type(exc).__name__,
            )
            raise SynthesisExecutionError() from exc

        if rejected_findings and not accepted_findings:
            # Every finding was dropped. Completing honestly with zero findings
            # and an explicit limitation is better than failing the run or
            # fabricating a replacement.
            response.limitations = [
                *response.limitations,
                ALL_FINDINGS_REJECTED_LIMITATION,
            ]
        response.findings = accepted_findings

        try:
            finding_ids = self._persist_findings(run, dossier.id, response)
            self._complete(
                run,
                response,
                evidence_rows,
                finding_ids,
                started_at,
                rejected_findings,
            )
            # The success transaction is committed exactly here. Any exception
            # before this point must roll back and mark the run failed; nothing
            # after a successful commit is allowed to mark it failed.
            self._session.commit()
        except Exception as exc:
            self._session.rollback()
            self._fail(run, "SYNTHESIS_PERSISTENCE_ERROR", GENERIC_SYNTHESIS_FAILURE)
            logger.warning(
                "Synthesis persistence failed for run %s (%s)",
                run.id,
                type(exc).__name__,
            )
            raise SynthesisExecutionError() from exc
        return run

    # ------------------------------------------------------------------
    # Scope resolution
    # ------------------------------------------------------------------
    def _resolve_scope(
        self, request: SynthesisRequest
    ) -> tuple[Dossier, str, list[Evidence]]:
        if request.dossier_id:
            dossier = self._dossiers.get_by_id(request.dossier_id)
            if dossier is None:
                raise NotFoundError("Dossier", request.dossier_id)
            protein_id = dossier.protein_id
            evidence_rows = self._evidence_for_dossier(dossier)
            if not evidence_rows:
                evidence_rows = self._evidence_for_protein(protein_id)
            return dossier, protein_id, evidence_rows

        if request.protein_id is None:  # defensive; the schema enforces one scope
            raise NotFoundError("Protein", "")
        protein = self._proteins.get_by_id(request.protein_id)
        if protein is None:
            raise NotFoundError("Protein", request.protein_id)
        dossier = self._get_or_create_dossier(protein.id, request.research_question)
        evidence_rows = self._evidence_for_protein(protein.id)
        return dossier, protein.id, evidence_rows

    def _get_or_create_dossier(self, protein_id: str, research_question: str) -> Dossier:
        existing = self._dossiers.get_by_protein_and_question(protein_id, research_question)
        if existing is not None:
            return existing
        try:
            # A savepoint keeps the outer transaction usable if a concurrent
            # request wins the unique (protein_id, research_question) constraint.
            with self._session.begin_nested():
                dossier = self._dossiers.create(
                    protein_id=protein_id, research_question=research_question
                )
        except IntegrityError:
            existing = self._dossiers.get_by_protein_and_question(
                protein_id, research_question
            )
            if existing is None:
                raise
            return existing
        return dossier

    def _evidence_for_dossier(self, dossier: Dossier) -> list[Evidence]:
        links = self._dossiers.list_evidence(dossier.id)
        rows: list[Evidence] = []
        for link in links:
            evidence = self._session.get(Evidence, link.evidence_id)
            if evidence is not None:
                rows.append(evidence)
        return rows

    def _evidence_for_protein(self, protein_id: str) -> list[Evidence]:
        rows, _ = self._evidence.list_by_entity(
            "protein", protein_id, limit=MAX_EVIDENCE_ITEMS, offset=0
        )
        return rows

    # ------------------------------------------------------------------
    # Validation / persistence
    # ------------------------------------------------------------------
    @classmethod
    def _partition_findings(
        cls,
        response: StructuredResearchResponse,
        supplied: dict[str, str],
    ) -> tuple[list[StructuredFinding], list[dict[str, Any]]]:
        """Split provider findings into retained and rejected sets.

        The checks are unchanged: a finding is rejected when it is uncited
        without an explicit ``insufficient``/``unsupported`` marker, references
        an evidence id that was not supplied, carries an empty quote, or quotes
        text absent from the cited excerpt. What changes is the response to a
        rejection: the offending finding is dropped (and recorded) instead of
        failing the whole run. Valid findings are still persisted.
        """
        accepted: list[StructuredFinding] = []
        rejected: list[dict[str, Any]] = []
        for finding in response.findings:
            reason = cls._rejection_reason(finding, supplied)
            if reason is None:
                accepted.append(finding)
                continue
            rejected.append(
                {
                    "reason": reason,
                    "statement": finding.statement,
                    "finding_type": finding.finding_type,
                    "citations": [
                        citation.model_dump() for citation in finding.citations
                    ],
                    "uncertainties": list(finding.uncertainties),
                }
            )

        # Derive the top-level citation list from retained findings only, so a
        # dropped finding can never leak an unknown id into the stored run.
        derived_ids: list[str] = []
        for finding in accepted:
            for citation in finding.citations:
                if citation.evidence_id not in derived_ids:
                    derived_ids.append(citation.evidence_id)
        response.cited_evidence_ids = derived_ids
        return accepted, rejected

    @classmethod
    def _rejection_reason(
        cls, finding: StructuredFinding, supplied: dict[str, str]
    ) -> str | None:
        """Return a machine-readable rejection reason, or ``None`` if retained."""
        if not finding.citations:
            # An unsupported claim is allowed only if it is explicitly marked
            # insufficient/unsupported; otherwise it is not evidence-grounded.
            if (finding.support_status or "").lower() in {
                SupportStatus.INSUFFICIENT.value,
                "unsupported",
            }:
                return None
            return "no_citations"
        for citation in finding.citations:
            if citation.evidence_id not in supplied:
                return "unknown_evidence_id"
            if not citation.quote.strip():
                return "quote_not_found"
            if not cls._quote_matches(citation.quote, supplied[citation.evidence_id]):
                return "quote_not_found"
        return None

    @classmethod
    def _quote_matches(cls, quote: str, excerpt: str) -> bool:
        """Accept a byte-exact quote or a whitespace-normalized equivalent.

        Normalization collapses runs of whitespace and strips, but stays
        case-sensitive; a quote that differs in wording is still rejected.
        """
        if quote in excerpt:
            return True
        normalized_quote = cls._normalize_whitespace(quote)
        if not normalized_quote:
            return False
        return normalized_quote in cls._normalize_whitespace(excerpt)

    @staticmethod
    def _normalize_whitespace(text: str) -> str:
        return " ".join(text.split())

    def _persist_findings(
        self,
        run: ProcessingRun,
        dossier_id: str,
        response: StructuredResearchResponse,
    ) -> list[str]:
        finding_ids: list[str] = []
        for finding in response.findings:
            support = self._support_status(finding.citations, finding.support_status)
            record = self._findings.create(
                dossier_id=dossier_id,
                run_id=run.id,
                statement=finding.statement,
                finding_type=finding.finding_type,
                citations=finding.citations,
                uncertainties=finding.uncertainties,
                support_status=support,
            )
            # AI findings are never auto-approved.
            assert record.review_status == ReviewStatus.PENDING.value
            finding_ids.append(record.id)
        return finding_ids

    @staticmethod
    def _support_status(citations: list[Any], declared: str | None) -> SupportStatus:
        if declared:
            try:
                value = SupportStatus(declared.lower())
            except ValueError:
                value = None
            if value is not None:
                return value
        return SupportStatus.UNASSESSED if citations else SupportStatus.INSUFFICIENT

    def _complete(
        self,
        run: ProcessingRun,
        response: StructuredResearchResponse,
        evidence_rows: list[Evidence],
        finding_ids: list[str],
        started_at: datetime,
        rejected_findings: list[dict[str, Any]],
    ) -> None:
        finished = _now()
        run.status = RunStatus.COMPLETED.value
        run.finished_at = finished
        run.model_name = response.model or run.model_name
        run.prompt_tokens = response.usage.prompt_tokens
        run.completion_tokens = response.usage.completion_tokens
        run.total_tokens = response.usage.total_tokens
        run.latency_ms = int((finished - started_at).total_seconds() * 1000)
        run.output_payload = {
            "response": response.model_dump(mode="json"),
            "finding_ids": finding_ids,
            "evidence_ids": [evidence.id for evidence in evidence_rows],
            "evidence_fingerprint": _evidence_fingerprint(evidence_rows),
            "provider": response.provider,
            "model": response.model,
            "synthesis_version": response.synthesis_version or SYNTHESIS_VERSION,
            "validation": {
                "valid": True,
                "accepted_count": len(finding_ids),
                "rejected_count": len(rejected_findings),
            },
            # Auditable record of findings the provider returned but that could
            # not be grounded; they are never persisted as findings.
            "rejected_findings": rejected_findings,
        }

    def _fail(self, run: ProcessingRun, code: str, message: str) -> None:
        """Best-effort failure persistence that never masks the original error.

        If the session is in a failed transaction state, it is rolled back
        before the failure row is written. A failure to persist the failure
        state is logged (without exception text) and swallowed so callers can
        still raise the original, already-mapped error.
        """
        try:
            if not self._session.is_active:
                self._session.rollback()
            persisted = self._session.get(ProcessingRun, run.id)
            target = persisted or run
            if target.status == RunStatus.COMPLETED.value:
                # A committed successful synthesis must never be rewritten.
                return
            target.status = RunStatus.FAILED.value
            target.error_code = code
            target.error_message = message
            target.finished_at = _now()
            self._session.commit()
        except Exception:
            try:
                self._session.rollback()
            except Exception:  # pragma: no cover - defensive rollback
                pass
            logger.warning(
                "Could not persist synthesis failure state for run %s",
                getattr(run, "id", "?"),
            )


def synthesis_to_read(
    run: ProcessingRun, *, superseded_by: str | None = None
) -> SynthesisRead:
    """Render a persisted synthesis run; never re-invents model output."""
    output = run.output_payload or {}
    response = output.get("response", {}) if isinstance(output, dict) else {}
    input_payload = run.input_payload or {}

    from app.schemas.synthesis import SynthesisFindingRead  # local import to avoid cycle

    raw_findings = response.get("findings", []) if isinstance(response, dict) else []
    finding_ids = output.get("finding_ids", []) if isinstance(output, dict) else []
    findings = []
    for index, raw in enumerate(raw_findings):
        findings.append(
            SynthesisFindingRead(
                finding_id=(finding_ids[index] if index < len(finding_ids) else None),
                statement=raw.get("statement", ""),
                finding_type=raw.get("finding_type", ""),
                citations=raw.get("citations", []),
                uncertainties=raw.get("uncertainties", []),
                support_status=_parse_support(raw.get("support_status"), raw.get("citations")),
            )
        )

    return SynthesisRead(
        id=run.id,
        dossier_id=run.dossier_id,
        protein_id=input_payload.get("protein_id"),
        research_question=input_payload.get("research_question", ""),
        status=run.status,
        provider=output.get("provider") if isinstance(output, dict) else None,
        model=run.model_name,
        prompt_version=run.prompt_version,
        synthesis_version=(
            output.get("synthesis_version") if isinstance(output, dict) else None
        ),
        summary=response.get("summary") if isinstance(response, dict) else None,
        findings=findings,
        cited_evidence_ids=(
            response.get("cited_evidence_ids", []) if isinstance(response, dict) else []
        ),
        evidence_ids_used=output.get("evidence_ids", []) if isinstance(output, dict) else [],
        uncertainties=response.get("uncertainties", []) if isinstance(response, dict) else [],
        limitations=response.get("limitations", []) if isinstance(response, dict) else [],
        missing_evidence=response.get("missing_evidence", []) if isinstance(response, dict) else [],
        suggested_follow_ups=(
            response.get("suggested_follow_ups", []) if isinstance(response, dict) else []
        ),
        error_code=run.error_code,
        error_message=run.error_message,
        review_required=True,
        superseded_by=superseded_by,
        created_at=run.created_at,
    )


def _parse_support(declared: Any, citations: Any) -> SupportStatus:
    if isinstance(declared, str):
        try:
            return SupportStatus(declared.lower())
        except ValueError:
            pass
    return SupportStatus.UNASSESSED if citations else SupportStatus.INSUFFICIENT