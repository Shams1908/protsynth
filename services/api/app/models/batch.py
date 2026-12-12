"""Batch processing domain ORM models.

A ``BatchJob`` orchestrates an existing deterministic workflow (initially
persisted protein ingestion) across multiple items. ``BatchJobItem`` records the
per-item lifecycle so partial success/failure is observable and a single item
failure never erases the successful outcomes of its siblings.

Batch jobs orchestrate existing services (``ProteinIngestionService``); they do
not re-implement any scientific logic.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.domain.enums import BatchItemStatus, BatchJobStatus


def _utcnow() -> datetime:
    return datetime.now(UTC)


class BatchJob(Base):
    """An observable batch job orchestrating an existing workflow."""

    __tablename__ = "batch_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    job_type: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default=BatchJobStatus.QUEUED.value, index=True, nullable=False
    )
    total_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completed_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    failed_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    skipped_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    # Idempotency control: a repeated submission with the same key returns the
    # already-created job instead of creating a duplicate batch.
    idempotency_key: Mapped[str | None] = mapped_column(
        String(128), unique=True, index=True, nullable=True
    )
    submitted_by: Mapped[str | None] = mapped_column(String(128), nullable=True)
    # Cooperative cancellation: the executor observes this between items and
    # never reports success while work is still running.
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Indexed because batch listings sort by creation time (newest first).
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True, nullable=False
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    items: Mapped[list["BatchJobItem"]] = relationship(
        "BatchJobItem", back_populates="batch", cascade="all, delete-orphan"
    )


class BatchJobItem(Base):
    """A single unit of work within a batch job, with isolated error handling."""

    __tablename__ = "batch_job_items"
    __table_args__ = (UniqueConstraint("batch_id", "item_key", name="uq_batch_item_key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("batch_jobs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    sequence_index: Mapped[int] = mapped_column(Integer, nullable=False)
    item_key: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default=BatchItemStatus.PENDING.value, index=True, nullable=False
    )
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    # Permanent validation errors are not retryable; transient upstream failures
    # are, so a retry never loops forever on unresolvable input.
    retryable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    input_payload: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    result_payload: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    batch: Mapped["BatchJob"] = relationship("BatchJob", back_populates="items")
