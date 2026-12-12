"""Batch submission and lifecycle orchestration (P2, BL-13).

The service validates the whole submission before persisting anything, dedupes
items within a submission, enforces a size limit, supports idempotent
submission, and delegates execution to an injected ``BatchExecutor``. Item
outcomes are persisted individually by :class:`BatchRunner`.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    BatchValidationError,
    InvalidBatchTransitionError,
    NotFoundError,
)
from app.domain.enums import BatchItemStatus, BatchJobStatus
from app.models.batch import BatchJob, BatchJobItem
from app.modules.batch.executor import BatchExecutor
from app.repositories.batch_repository import BatchRepository
from app.schemas.batch import MAX_BATCH_ITEMS, BatchCreateRequest

__all__ = ["MAX_BATCH_ITEMS", "BatchService"]

_ACCESSION_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")
_MAX_ACCESSION_LENGTH = 64

#: States from which a retry may requeue eligible failed items.
_RETRYABLE_JOB_STATES = {
    BatchJobStatus.COMPLETED_WITH_ERRORS.value,
    BatchJobStatus.FAILED.value,
    BatchJobStatus.CANCELLED.value,
}

#: States from which cancellation may be requested.
_CANCELLABLE_JOB_STATES = {
    BatchJobStatus.QUEUED.value,
    BatchJobStatus.RUNNING.value,
}


def _now() -> datetime:
    return datetime.now(UTC)


class BatchService:
    """Coordinates batch validation, persistence, and lifecycle transitions."""

    def __init__(self, session: Session, executor: BatchExecutor) -> None:
        self._session = session
        self._executor = executor
        self._repo = BatchRepository(session)

    async def create(self, request: BatchCreateRequest) -> tuple[BatchJob, bool]:
        self._validate(request)

        if request.idempotency_key:
            existing = self._repo.get_by_idempotency_key(request.idempotency_key)
            if existing is not None:
                return existing, False

        keys = [item.accession.strip() for item in request.items]
        unique: list[str] = []
        duplicates: list[str] = []
        seen: set[str] = set()
        for key in keys:
            lowered = key.lower()
            if lowered in seen:
                duplicates.append(key)
                continue
            seen.add(lowered)
            unique.append(key)

        try:
            job = self._repo.create_job(
                job_type=request.job_type,
                total_items=len(keys),
                idempotency_key=request.idempotency_key,
                submitted_by=request.submitted_by,
            )
            index = 0
            for key in unique:
                self._repo.add_item(
                    batch_id=job.id,
                    sequence_index=index,
                    item_key=key,
                    status=BatchItemStatus.PENDING.value,
                    retryable=True,
                    input_payload={"accession": key},
                )
                index += 1
            for key in duplicates:
                self._repo.add_item(
                    batch_id=job.id,
                    sequence_index=index,
                    item_key=key,
                    status=BatchItemStatus.SKIPPED.value,
                    retryable=False,
                    input_payload={"accession": key},
                    error_code="DUPLICATE_ITEM",
                    error_message="Duplicate accession within this submission.",
                )
                index += 1
            self._repo.recalculate_counts(job.id)
            self._session.commit()
        except IntegrityError:
            # Concurrent submission with the same idempotency key.
            self._session.rollback()
            if request.idempotency_key:
                existing = self._repo.get_by_idempotency_key(request.idempotency_key)
                if existing is not None:
                    return existing, False
            raise

        await self._executor.schedule(job.id)

        self._session.expire_all()
        refreshed = self._repo.get_by_id(job.id)
        return (refreshed or job), True

    def list(self, limit: int, offset: int, status: str | None) -> tuple[list[BatchJob], int]:
        return self._repo.list_paginated(limit=limit, offset=offset, status=status)

    def get(self, batch_id: str) -> tuple[BatchJob, list[BatchJobItem]]:
        job = self._repo.get_by_id(batch_id)
        if job is None:
            raise NotFoundError("Batch job", batch_id)
        return job, self._repo.list_items(batch_id)

    async def retry(self, batch_id: str) -> BatchJob:
        job = self._repo.get_by_id(batch_id)
        if job is None:
            raise NotFoundError("Batch job", batch_id)
        if job.status not in _RETRYABLE_JOB_STATES:
            raise InvalidBatchTransitionError(
                job.status, "retry", sorted(_RETRYABLE_JOB_STATES)
            )

        items = self._repo.list_items(batch_id)
        eligible = [
            item
            for item in items
            if item.status == BatchItemStatus.FAILED.value and item.retryable
        ]
        if not eligible:
            raise InvalidBatchTransitionError(
                job.status, "retry (no retryable failed items)", sorted(_RETRYABLE_JOB_STATES)
            )

        # Single-scheduler decision: the conditional transition only succeeds
        # for one caller. Concurrent retries therefore cannot both requeue and
        # schedule the same job.
        if not self._repo.try_requeue_for_retry(batch_id, _RETRYABLE_JOB_STATES):
            self._session.rollback()
            current = self._repo.get_by_id(batch_id)
            raise InvalidBatchTransitionError(
                current.status if current is not None else job.status,
                "retry",
                sorted(_RETRYABLE_JOB_STATES),
            )

        requeued = self._repo.requeue_failed_items(batch_id)
        if requeued == 0:
            self._session.rollback()
            raise InvalidBatchTransitionError(
                job.status,
                "retry (no retryable failed items)",
                sorted(_RETRYABLE_JOB_STATES),
            )

        self._session.expire_all()
        self._repo.recalculate_counts(batch_id)
        self._session.commit()

        await self._executor.schedule(batch_id)

        self._session.expire_all()
        return self._repo.get_by_id(batch_id) or job

    async def cancel(self, batch_id: str) -> BatchJob:
        # Row lock (PostgreSQL) + refreshed read so a concurrent transition is
        # not silently overwritten. SQLite ignores FOR UPDATE but serializes
        # writers at the database level.
        job = self._repo.get_by_id_for_update(batch_id)
        if job is None:
            raise NotFoundError("Batch job", batch_id)
        if job.status not in _CANCELLABLE_JOB_STATES:
            raise InvalidBatchTransitionError(
                job.status, "cancel", sorted(_CANCELLABLE_JOB_STATES)
            )

        now = _now()
        job.cancel_requested = True
        for item in self._repo.list_pending_items(batch_id):
            item.status = BatchItemStatus.CANCELLED.value
            item.finished_at = now

        if job.status == BatchJobStatus.QUEUED.value:
            # Not started yet: cancellation completes immediately.
            job.status = BatchJobStatus.CANCELLED.value
            job.completed_at = now
        # A running job stays ``running`` until the runner observes the flag and
        # finalizes — cancellation never claims success while work continues.

        self._repo.recalculate_counts(batch_id)
        self._session.commit()
        self._session.expire_all()
        return self._repo.get_by_id(batch_id) or job

    # ------------------------------------------------------------------
    # Validation
    # ------------------------------------------------------------------
    @staticmethod
    def _validate(request: BatchCreateRequest) -> None:
        if not request.items:
            raise BatchValidationError("A batch must contain at least one item.")
        if len(request.items) > MAX_BATCH_ITEMS:
            raise BatchValidationError(
                f"A batch may contain at most {MAX_BATCH_ITEMS} items.",
                details={"limit": MAX_BATCH_ITEMS, "submitted": len(request.items)},
            )

        invalid: list[dict[str, object]] = []
        for index, item in enumerate(request.items):
            accession = item.accession.strip()
            if len(accession) > _MAX_ACCESSION_LENGTH or not _ACCESSION_PATTERN.match(accession):
                invalid.append({"index": index, "accession": item.accession})
        if invalid:
            raise BatchValidationError(
                "One or more accessions are malformed.",
                details={"invalid_items": invalid[:20]},
            )