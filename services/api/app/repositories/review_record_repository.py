"""ReviewRecord repository: append-only review audit trail."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.enums import ReviewRecordType
from app.models.review_record import ReviewRecord
from app.repositories.base import BaseRepository


class ReviewRecordRepository(BaseRepository[ReviewRecord]):
    """Append-only data access for review decisions and annotations.

    There is deliberately no update or delete method: history must never be
    rewritten.
    """

    def __init__(self, session: Session) -> None:
        super().__init__(session, ReviewRecord)

    def add_entity_decision(
        self,
        *,
        entity_type: str,
        entity_id: str,
        reviewer: str,
        previous_status: str,
        decision: str,
        notes: str | None,
    ) -> ReviewRecord:
        record = ReviewRecord(
            entity_type=entity_type,
            entity_id=entity_id,
            reviewer=reviewer,
            review_status=decision,
            previous_status=previous_status,
            record_type=ReviewRecordType.DECISION.value,
            review_notes=notes,
        )
        return self.add(record)

    def add_entity_annotation(
        self,
        *,
        entity_type: str,
        entity_id: str,
        reviewer: str,
        current_status: str,
        notes: str,
    ) -> ReviewRecord:
        record = ReviewRecord(
            entity_type=entity_type,
            entity_id=entity_id,
            reviewer=reviewer,
            review_status=current_status,
            previous_status=current_status,
            record_type=ReviewRecordType.ANNOTATION.value,
            review_notes=notes,
        )
        return self.add(record)

    def add_decision(
        self,
        *,
        finding_id: str,
        reviewer: str,
        previous_status: str,
        decision: str,
        notes: str | None,
    ) -> ReviewRecord:
        return self.add_entity_decision(
            entity_type="finding",
            entity_id=finding_id,
            reviewer=reviewer,
            previous_status=previous_status,
            decision=decision,
            notes=notes,
        )

    def add_annotation(
        self,
        *,
        finding_id: str,
        reviewer: str,
        current_status: str,
        notes: str,
    ) -> ReviewRecord:
        return self.add_entity_annotation(
            entity_type="finding",
            entity_id=finding_id,
            reviewer=reviewer,
            current_status=current_status,
            notes=notes,
        )

    def list_for_entity(self, entity_type: str, entity_id: str) -> list[ReviewRecord]:
        """Return the audit trail, oldest first (append-only order)."""
        stmt = (
            select(ReviewRecord)
            .where(
                ReviewRecord.entity_type == entity_type,
                ReviewRecord.entity_id == entity_id,
            )
            .order_by(ReviewRecord.reviewed_at, ReviewRecord.id)
        )
        return list(self.session.scalars(stmt).all())