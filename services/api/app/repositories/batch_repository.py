"""Batch job repository: observable, item-level batch state."""

from datetime import datetime
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.domain.enums import BatchItemStatus, BatchJobStatus
from app.models.batch import BatchJob, BatchJobItem
from app.repositories.base import BaseRepository


class BatchRepository(BaseRepository[BatchJob]):
    """Data access for batch jobs and their items."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, BatchJob)

    def get_by_idempotency_key(self, key: str) -> BatchJob | None:
        stmt = select(BatchJob).where(BatchJob.idempotency_key == key)
        return self.session.scalar(stmt)

    def get_by_id_for_update(self, batch_id: str) -> BatchJob | None:
        """Load a job while taking a row lock (where the backend supports it).

        PostgreSQL honours ``FOR UPDATE``; SQLite silently ignores it and relies
        on its database-level write lock instead.
        """
        stmt = (
            select(BatchJob)
            .where(BatchJob.id == batch_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return self.session.scalar(stmt)

    def get_by_id_fresh(self, batch_id: str) -> BatchJob | None:
        """Re-read a job from the database, bypassing a stale identity map.

        ``Session.get`` may return an already-loaded instance whose attributes
        are stale. ``populate_existing`` forces a refresh so finalization
        observes state committed by another session (e.g. a cancellation).
        """
        stmt = (
            select(BatchJob)
            .where(BatchJob.id == batch_id)
            .execution_options(populate_existing=True)
        )
        return self.session.scalar(stmt)

    def create_job(
        self,
        *,
        job_type: str,
        total_items: int,
        idempotency_key: str | None,
        submitted_by: str | None,
    ) -> BatchJob:
        job = BatchJob(
            job_type=job_type,
            status=BatchJobStatus.QUEUED.value,
            total_items=total_items,
            completed_items=0,
            failed_items=0,
            skipped_items=0,
            idempotency_key=idempotency_key,
            submitted_by=submitted_by,
            cancel_requested=False,
        )
        return self.add(job)

    def add_item(
        self,
        *,
        batch_id: str,
        sequence_index: int,
        item_key: str,
        status: str,
        retryable: bool = True,
        input_payload: dict[str, Any] | None = None,
        error_code: str | None = None,
        error_message: str | None = None,
    ) -> BatchJobItem:
        item = BatchJobItem(
            batch_id=batch_id,
            sequence_index=sequence_index,
            item_key=item_key,
            status=status,
            retryable=retryable,
            input_payload=input_payload or {},
            error_code=error_code,
            error_message=error_message,
            attempts=0,
        )
        self.session.add(item)
        self.session.flush()
        return item

    def list_items(self, batch_id: str) -> list[BatchJobItem]:
        stmt = (
            select(BatchJobItem)
            .where(BatchJobItem.batch_id == batch_id)
            .order_by(BatchJobItem.sequence_index, BatchJobItem.id)
        )
        return list(self.session.scalars(stmt).all())

    def list_pending_items(self, batch_id: str) -> list[BatchJobItem]:
        stmt = (
            select(BatchJobItem)
            .where(
                BatchJobItem.batch_id == batch_id,
                BatchJobItem.status == BatchItemStatus.PENDING.value,
            )
            .order_by(BatchJobItem.sequence_index, BatchJobItem.id)
        )
        return list(self.session.scalars(stmt).all())

    def get_item(self, item_id: str) -> BatchJobItem | None:
        return self.session.get(BatchJobItem, item_id)

    # ------------------------------------------------------------------
    # Atomic state transitions (concurrency safety)
    # ------------------------------------------------------------------
    def try_claim_job(self, batch_id: str, now: datetime) -> bool:
        """Atomically move a ``queued`` job to ``running``.

        Only the caller whose conditional ``UPDATE`` affects a row may execute
        the job, so two schedulers cannot both start the same job. This is a
        database-backed decision rather than an in-memory lock.
        """
        stmt = (
            update(BatchJob)
            .where(
                BatchJob.id == batch_id,
                BatchJob.status == BatchJobStatus.QUEUED.value,
            )
            .values(
                status=BatchJobStatus.RUNNING.value,
                started_at=func.coalesce(BatchJob.started_at, now),
            )
            .execution_options(synchronize_session=False)
        )
        return self.session.execute(stmt).rowcount == 1

    def try_requeue_for_retry(self, batch_id: str, from_statuses: set[str]) -> bool:
        """Atomically move a retryable terminal job back to ``queued``.

        Returns ``True`` only for the caller that won the transition; a
        concurrent retry of the same job sees ``rowcount == 0``.
        """
        stmt = (
            update(BatchJob)
            .where(
                BatchJob.id == batch_id,
                BatchJob.status.in_(tuple(from_statuses)),
            )
            .values(
                status=BatchJobStatus.QUEUED.value,
                cancel_requested=False,
                error_message=None,
                completed_at=None,
            )
            .execution_options(synchronize_session=False)
        )
        return self.session.execute(stmt).rowcount == 1

    def requeue_failed_items(self, batch_id: str) -> int:
        """Atomically requeue only failed-and-retryable items.

        Completed and skipped items are never touched, so successful work is
        preserved. Returns the number of requeued rows.
        """
        stmt = (
            update(BatchJobItem)
            .where(
                BatchJobItem.batch_id == batch_id,
                BatchJobItem.status == BatchItemStatus.FAILED.value,
                BatchJobItem.retryable.is_(True),
            )
            .values(
                status=BatchItemStatus.PENDING.value,
                error_code=None,
                error_message=None,
                started_at=None,
                finished_at=None,
            )
            .execution_options(synchronize_session=False)
        )
        return self.session.execute(stmt).rowcount

    def claim_item(self, item_id: str, now: datetime) -> bool:
        """Atomically claim a still-pending item for this runner.

        The conditional ``UPDATE`` only matches when the item is still
        ``pending``; a second runner (or a re-execution) therefore cannot claim
        an item that was already claimed or completed.
        """
        stmt = (
            update(BatchJobItem)
            .where(
                BatchJobItem.id == item_id,
                BatchJobItem.status == BatchItemStatus.PENDING.value,
            )
            .values(
                status=BatchItemStatus.RUNNING.value,
                started_at=now,
                attempts=func.coalesce(BatchJobItem.attempts, 0) + 1,
            )
            .execution_options(synchronize_session=False)
        )
        return self.session.execute(stmt).rowcount == 1

    def list_paginated(
        self, limit: int = 20, offset: int = 0, status: str | None = None
    ) -> tuple[list[BatchJob], int]:
        filters = []
        if status is not None:
            filters.append(BatchJob.status == status)
        total = self.session.scalar(
            select(func.count()).select_from(BatchJob).where(*filters)
        )
        stmt = (
            select(BatchJob)
            .where(*filters)
            .order_by(BatchJob.created_at.desc(), BatchJob.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)

    def recalculate_counts(self, batch_id: str) -> BatchJob | None:
        """Recompute counters from persisted item states (never from memory)."""
        job = self.get_by_id(batch_id)
        if job is None:
            return None
        rows = self.session.execute(
            select(BatchJobItem.status, func.count())
            .where(BatchJobItem.batch_id == batch_id)
            .group_by(BatchJobItem.status)
        ).all()
        counts = {status: int(count) for status, count in rows}
        job.completed_items = counts.get(BatchItemStatus.COMPLETED.value, 0)
        job.failed_items = counts.get(BatchItemStatus.FAILED.value, 0)
        job.skipped_items = counts.get(BatchItemStatus.SKIPPED.value, 0)
        self.session.flush()
        return job

    def mark_started(self, batch_id: str, now: datetime) -> None:
        job = self.get_by_id(batch_id)
        if job is None:
            return
        job.status = BatchJobStatus.RUNNING.value
        if job.started_at is None:
            job.started_at = now
        self.session.flush()