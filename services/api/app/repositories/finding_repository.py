"""Finding repository: system conclusions awaiting review."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.providers.base import EvidenceCitation
from app.domain.enums import ReviewStatus, SupportStatus
from app.models.dossier import Dossier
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
        support_status: SupportStatus = SupportStatus.UNASSESSED,
    ) -> Finding:
        # Generated findings always start ``pending``. The support status may be
        # supplied by the synthesis layer (e.g. ``insufficient`` when no citation
        # was produced); the default remains ``unassessed``.
        finding = Finding(
            dossier_id=dossier_id,
            run_id=run_id,
            statement=statement,
            finding_type=finding_type,
            citations=[citation.model_dump() for citation in (citations or [])],
            uncertainties=list(uncertainties or []),
            support_status=support_status.value,
            review_status=ReviewStatus.PENDING.value,
            version=0,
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

    def list_filtered(
        self,
        *,
        review_status: str | None = None,
        dossier_id: str | None = None,
        protein_id: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Finding], int]:
        """Filter findings by review status, dossier, and/or protein.

        Protein scoping joins the finding's dossier to its protein — the existing
        relationship — rather than inventing a new column.
        """
        stmt = select(Finding)
        count_stmt = select(func.count()).select_from(Finding)
        if protein_id is not None or dossier_id is not None:
            stmt = stmt.join(Dossier, Dossier.id == Finding.dossier_id)
            count_stmt = count_stmt.join(Dossier, Dossier.id == Finding.dossier_id)

        filters = []
        if review_status is not None:
            filters.append(Finding.review_status == review_status)
        if dossier_id is not None:
            filters.append(Finding.dossier_id == dossier_id)
        if protein_id is not None:
            filters.append(Dossier.protein_id == protein_id)

        total = self.session.scalar(count_stmt.where(*filters))
        stmt = (
            stmt.where(*filters)
            .order_by(Finding.created_at, Finding.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)

    def revise_statement(self, finding_id: str, revised_statement: str) -> Finding | None:
        """Record a revision without ever overwriting the original statement."""
        finding = self.get_by_id(finding_id)
        if finding is None:
            return None
        finding.revised_statement = revised_statement
        finding.review_status = ReviewStatus.REVISED.value
        self.session.flush()
        return finding
