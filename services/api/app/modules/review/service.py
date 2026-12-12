"""Human-in-the-loop review orchestration (P2, BL-11).

Findings are the review subjects: they carry the original system/AI statement,
its evidence citations, and provenance. A reviewer decision updates the
finding's *current* review status and appends an immutable ``ReviewRecord`` to
the audit trail. The original statement, citations, evidence, and prior
decisions are never overwritten.

Identity limitation: the application has no authentication system, so a
reviewer identity is supplied as text. When none is supplied, the actor is
recorded honestly as ``"anonymous researcher"`` rather than inventing a user.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.ai.providers.base import EvidenceCitation
from app.core.exceptions import (
    InvalidReviewTransitionError,
    NotFoundError,
    ReviewConflictError,
)
from app.domain.enums import ReviewStatus
from app.models.evidence import Evidence
from app.models.finding import Finding
from app.models.processing_run import ProcessingRun
from app.repositories.dossier_repository import DossierRepository
from app.repositories.evidence_repository import EvidenceRepository
from app.repositories.finding_repository import FindingRepository
from app.repositories.review_record_repository import ReviewRecordRepository
from app.schemas.evidence import EvidenceRead
from app.schemas.processing_run import ProcessingRunRead
from app.schemas.review import (
    ALLOWED_REVIEW_TRANSITIONS,
    ResolvedCitationRead,
    ReviewAnnotationRequest,
    ReviewDecisionRequest,
    ReviewDetailRead,
    ReviewHistoryEntryRead,
    ReviewItemRead,
)

__all__ = ["ANONYMOUS_REVIEWER", "ReviewService"]

#: Honest fallback when no authenticated reviewer identity exists.
ANONYMOUS_REVIEWER = "anonymous researcher"


def _reviewer(value: str | None) -> str:
    candidate = value.strip() if isinstance(value, str) else ""
    return candidate or ANONYMOUS_REVIEWER


class ReviewService:
    """Coordinates review listing, decisions, annotations, and audit history."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._findings = FindingRepository(session)
        self._records = ReviewRecordRepository(session)
        self._evidence = EvidenceRepository(session)
        self._dossiers = DossierRepository(session)

    # ------------------------------------------------------------------
    # Reads
    # ------------------------------------------------------------------
    def list_items(
        self,
        *,
        review_status: str | None,
        dossier_id: str | None,
        protein_id: str | None,
        limit: int,
        offset: int,
    ) -> tuple[list[ReviewItemRead], int]:
        findings, total = self._findings.list_filtered(
            review_status=review_status,
            dossier_id=dossier_id,
            protein_id=protein_id,
            limit=limit,
            offset=offset,
        )
        return [self._build_item(finding) for finding in findings], total

    def get_detail(self, finding_id: str) -> ReviewDetailRead:
        finding = self._findings.get_by_id(finding_id)
        if finding is None:
            raise NotFoundError("Finding", finding_id)
        item = self._build_item(finding)
        history = [
            ReviewHistoryEntryRead.model_validate(record)
            for record in self._records.list_for_entity("finding", finding_id)
        ]
        return ReviewDetailRead(**item.model_dump(), history=history)

    # ------------------------------------------------------------------
    # Decisions / annotations
    # ------------------------------------------------------------------
    def decide(self, finding_id: str, request: ReviewDecisionRequest) -> ReviewDetailRead:
        # Lock the row for the duration of the transaction where the backend
        # supports it, then enforce the optimistic version check.
        finding = self._session.get(Finding, finding_id, with_for_update=True)
        if finding is None:
            raise NotFoundError("Finding", finding_id)

        current = ReviewStatus(finding.review_status)
        allowed = ALLOWED_REVIEW_TRANSITIONS.get(current, set())
        if request.decision not in allowed:
            raise InvalidReviewTransitionError(
                current.value,
                request.decision.value,
                sorted(status.value for status in allowed),
            )

        if request.expected_version is not None and request.expected_version != finding.version:
            raise ReviewConflictError(finding_id, request.expected_version, finding.version)

        reviewer = _reviewer(request.reviewer)
        try:
            finding.review_status = request.decision.value
            finding.version = (finding.version or 0) + 1
            if request.decision is ReviewStatus.REVISED and request.revised_statement:
                # Revisions land in ``revised_statement``; the original
                # ``statement`` is never overwritten.
                finding.revised_statement = request.revised_statement.strip()

            self._records.add_decision(
                finding_id=finding_id,
                reviewer=reviewer,
                previous_status=current.value,
                decision=request.decision.value,
                notes=request.notes,
            )
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        return self.get_detail(finding_id)

    def annotate(
        self, finding_id: str, request: ReviewAnnotationRequest
    ) -> ReviewHistoryEntryRead:
        finding = self._findings.get_by_id(finding_id)
        if finding is None:
            raise NotFoundError("Finding", finding_id)

        reviewer = _reviewer(request.reviewer)
        try:
            record = self._records.add_annotation(
                finding_id=finding_id,
                reviewer=reviewer,
                current_status=finding.review_status,
                notes=request.notes,
            )
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        return ReviewHistoryEntryRead.model_validate(record)

    # ------------------------------------------------------------------
    # Internal
    # ------------------------------------------------------------------
    def _build_item(self, finding: Finding) -> ReviewItemRead:
        dossier = self._dossiers.get_by_id(finding.dossier_id)
        protein_id = dossier.protein_id if dossier is not None else None

        citations = [EvidenceCitation.model_validate(item) for item in finding.citations or []]
        resolved: list[ResolvedCitationRead] = []
        missing: list[str] = []
        for citation in citations:
            evidence = self._session.get(Evidence, citation.evidence_id)
            if evidence is None:
                # A citation that does not resolve to a persisted evidence record
                # is surfaced as missing; it is never fabricated into evidence.
                missing.append(citation.evidence_id)
                continue
            resolved.append(
                ResolvedCitationRead(
                    evidence_id=citation.evidence_id,
                    quote=citation.quote,
                    evidence=EvidenceRead.model_validate(evidence),
                )
            )

        run = None
        if finding.run_id:
            run_model = self._session.get(ProcessingRun, finding.run_id)
            if run_model is not None:
                run = ProcessingRunRead.model_validate(run_model)

        return ReviewItemRead(
            finding_id=finding.id,
            dossier_id=finding.dossier_id,
            protein_id=protein_id,
            statement=finding.statement,
            revised_statement=finding.revised_statement,
            finding_type=finding.finding_type,
            support_status=finding.support_status,
            review_status=finding.review_status,
            version=finding.version,
            citations=citations,
            resolved_citations=resolved,
            missing_evidence_ids=missing,
            uncertainties=list(finding.uncertainties or []),
            run=run,
            created_at=finding.created_at,
        )