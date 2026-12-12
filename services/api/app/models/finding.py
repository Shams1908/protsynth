"""Finding domain ORM model.

A ``Finding`` is what the *system* concludes from a dossier's evidence set. It is
deliberately distinct from ``Evidence`` (what a source says) and ``ReviewRecord``
(what a human decides). Generated findings always start ``pending`` and
``unassessed``; ``statement`` is never overwritten — revisions land in
``revised_statement``.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.domain.enums import ReviewStatus, SupportStatus


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Finding(Base):
    """A system-generated, evidence-grounded finding awaiting human review."""

    __tablename__ = "findings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    dossier_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dossiers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    run_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("processing_runs.id", ondelete="SET NULL"), index=True, nullable=True
    )
    statement: Mapped[str] = mapped_column(Text, nullable=False)
    revised_statement: Mapped[str | None] = mapped_column(Text, nullable=True)
    finding_type: Mapped[str] = mapped_column(String(64), nullable=False)
    citations: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    support_status: Mapped[str] = mapped_column(
        String(32), default=SupportStatus.UNASSESSED.value, nullable=False
    )
    review_status: Mapped[str] = mapped_column(
        String(32), default=ReviewStatus.PENDING.value, index=True, nullable=False
    )
    uncertainties: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    # Optimistic-locking version. Every committed review decision increments it
    # so a concurrent decision carrying a stale version is rejected instead of
    # silently overwriting the other reviewer's decision.
    version: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
