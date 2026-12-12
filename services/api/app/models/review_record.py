"""ReviewRecord domain ORM model."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import DateTime, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.domain.enums import ReviewRecordType


class ReviewRecord(Base):
    """Append-only human-in-the-loop audit record for a finding.

    Records are never updated or deleted. A ``decision`` changes the finding's
    review status and stores the ``previous_status`` so the transition is
    auditable; an ``annotation`` adds a reviewer qualifier without changing the
    decision. The original finding and its evidence references are never
    overwritten by a review.
    """

    __tablename__ = "review_records"
    __table_args__ = (Index("ix_review_records_entity", "entity_type", "entity_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(36), nullable=False)
    reviewer: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    review_status: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    # Additive: the decision state immediately before this record was written
    # (``null`` for annotations or the first decision from ``pending``).
    previous_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    record_type: Mapped[str] = mapped_column(
        String(16), default=ReviewRecordType.DECISION.value, nullable=False
    )
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
