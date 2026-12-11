"""Finding repository: system conclusions awaiting review."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import EvidenceCitation
from app.domain.enums import ReviewStatus, SupportStatus
from app.models.finding import Finding
from app.repositories.base import BaseRepository


class FindingRepository(BaseRepository[Finding]):
    """Data access layer for findings.

    Generated findings always start ``unassessed`` and ``pending``; those fields
    are set here and not exposed on the create input.
    """

    def __init__(self, session: Session) -> None:
        super().__init__(session, Finding)

    def create(
        self,
        *,
        dossier_id: str,
        statement: str,
        finding_type: str,
        citations: list[EvidenceCitation] | None = None,
        run_id: str | None = None,
        uncertainties: list[str] | None = None,
    ) -> Finding:
        finding = Finding(
            dossier_id=dossier_id,
            run_id=run_id,
            statement=statement,
            finding_type=finding_type,
            citations=[citation.model_dump() for citation in (citations or [])],
            uncertainties=list(uncertainties or []),
            support_status=SupportStatus.UNASSESSED.value,
            review_status=ReviewStatus.PENDING.value,
        )
        return self.add(finding)

    def list_by_dossier(self, dossier_id: str) -> list[Finding]:
        stmt = (
            select(Finding)
            .where(Finding.dossier_id == dossier_id)
            .order_by(Finding.created_at, Finding.id)
        )
        return list(self.session.scalars(stmt).all())

    def list_by_dossier_and_review_status(
        self, dossier_id: str, review_status: str
    ) -> list[Finding]:
        stmt = (
            select(Finding)
            .where(Finding.dossier_id == dossier_id, Finding.review_status == review_status)
            .order_by(Finding.created_at, Finding.id)
        )
        return list(self.session.scalars(stmt).all())

    def revise_statement(self, finding_id: str, revised_statement: str) -> Finding | None:
        """Record a revision without ever overwriting the original statement."""
        finding = self.get_by_id(finding_id)
        if finding is None:
            return None
        finding.revised_statement = revised_statement
        finding.review_status = ReviewStatus.REVISED.value
        self.session.flush()
        return finding
