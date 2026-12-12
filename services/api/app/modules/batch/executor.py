"""Batch execution backends.

ProtSynth has no external task queue or worker. The production-compatible
backend is therefore an **in-process** executor thread that runs each job with
its own database session. This is a real limitation: an in-process job is not
durable across a process restart. ``recover_interrupted_batches`` is run at
startup to mark jobs that were running when the process stopped as failed
(never falsely completed) so retryable items can be retried explicitly.

``InlineBatchExecutor`` runs a job synchronously on an existing session. It is
used by automated tests (and any caller that wants deterministic completion).
"""

from __future__ import annotations

import asyncio
import logging
import threading
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.domain.enums import BatchItemStatus, BatchJobStatus
from app.models.batch import BatchJob
from app.modules.batch.runner import BatchRunner
from app.pipelines.ingestion.protein_ingestion import ProteinIngestionPipeline
from app.repositories.batch_repository import BatchRepository

__all__ = [
    "BatchExecutor",
    "InlineBatchExecutor",
    "ThreadBatchExecutor",
    "recover_interrupted_batches",
]

logger = logging.getLogger(__name__)


class BatchExecutor(Protocol):
    """Schedules execution of an already-persisted batch job."""

    async def schedule(self, batch_id: str) -> None:
        """Begin execution (may run inline or asynchronously)."""
        ...


class InlineBatchExecutor:
    """Runs the batch synchronously on a supplied session (deterministic/tests)."""

    def __init__(self, session: Session, pipeline: ProteinIngestionPipeline) -> None:
        self._session = session
        self._pipeline = pipeline

    async def schedule(self, batch_id: str) -> None:
        await BatchRunner(self._session, self._pipeline).run(batch_id)


class ThreadBatchExecutor:
    """Runs each batch in a daemon thread with a dedicated database session."""

    def __init__(
        self, pipeline_factory: Callable[[], ProteinIngestionPipeline]
    ) -> None:
        self._pipeline_factory = pipeline_factory

    async def schedule(self, batch_id: str) -> None:
        thread = threading.Thread(
            target=self._run_in_thread,
            args=(batch_id,),
            name=f"protsynth-batch-{batch_id}",
            daemon=True,
        )
        thread.start()

    def _run_in_thread(self, batch_id: str) -> None:
        try:
            asyncio.run(self._run_async(batch_id))
        except Exception:  # pragma: no cover - defensive thread boundary
            logger.exception("Batch %s execution thread failed", batch_id)

    async def _run_async(self, batch_id: str) -> None:
        session = SessionLocal()
        try:
            await BatchRunner(session, self._pipeline_factory()).run(batch_id)
        finally:
            session.close()


def recover_interrupted_batches(session: Session | None = None) -> None:
    """Recover jobs left ``queued`` or ``running`` by a dead process.

    In-process execution is not durable across restarts, so any job that never
    reached a terminal state is recovered. Interrupted ``pending``/``running``
    items are moved to ``failed`` with ``retryable=True`` (never ``completed``),
    which lets the existing retry API resume them. Completed, skipped and
    already-failed items are preserved exactly as persisted.

    The transition is idempotent: after the first pass no job remains
    ``queued``/``running``, so a second pass makes no changes. Terminal jobs are
    never selected. Counters are recomputed from persisted item states.
    """
    owns_session = session is None
    if session is None:
        session = SessionLocal()
    try:
        jobs = list(
            session.scalars(
                select(BatchJob).where(
                    BatchJob.status.in_(
                        (
                            BatchJobStatus.QUEUED.value,
                            BatchJobStatus.RUNNING.value,
                        )
                    )
                )
            ).all()
        )
        if not jobs:
            return
        now = datetime.now(UTC)
        repo = BatchRepository(session)
        recovered = 0
        for job in jobs:
            interrupted = False
            for item in repo.list_items(job.id):
                if item.status in (
                    BatchItemStatus.PENDING.value,
                    BatchItemStatus.RUNNING.value,
                ):
                    item.status = BatchItemStatus.FAILED.value
                    item.retryable = True
                    item.error_code = "INTERRUPTED"
                    item.error_message = (
                        "Processing was interrupted by a process restart. Retry to resume."
                    )
                    item.finished_at = now
                    interrupted = True

            # The session is configured with autoflush=False, so persist the
            # item-state changes before recomputing counters from the database.
            session.flush()
            job = repo.recalculate_counts(job.id)
            if job is None:
                continue

            job = repo.get_by_id_fresh(job.id)
            if job is None:
                continue

            if job.cancel_requested:
                job.status = BatchJobStatus.CANCELLED.value
                job.completed_at = now
            elif interrupted:
                # Unfinished work is never reported as completed.
                job.status = BatchJobStatus.FAILED.value
                job.error_message = (
                    "Interrupted by a process restart; in-process execution is not durable. "
                    "Retry retryable items to continue."
                )
                job.completed_at = now
            else:
                total = job.total_items
                resolved = job.completed_items + job.failed_items + job.skipped_items
                if total == 0:
                    job.status = BatchJobStatus.COMPLETED.value
                    job.completed_at = now
                elif resolved >= total:
                    if job.failed_items == total:
                        job.status = BatchJobStatus.FAILED.value
                    elif job.failed_items > 0:
                        job.status = BatchJobStatus.COMPLETED_WITH_ERRORS.value
                    else:
                        job.status = BatchJobStatus.COMPLETED.value
                    job.completed_at = now
                # Otherwise unresolved item state remains; leave the job
                # untouched rather than inventing a terminal state.

            recovered += 1

        session.commit()
        logger.warning("Recovered %d interrupted batch job(s)", recovered)
    except Exception:
        # Missing tables (e.g. before the first migration) or an unavailable
        # database must never prevent the API from starting.
        session.rollback()
        logger.warning("Batch recovery skipped (database not ready).")
    finally:
        if owns_session:
            session.close()