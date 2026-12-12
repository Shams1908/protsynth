"""Batch runner: item-isolated orchestration of an existing workflow.

The runner never re-implements scientific logic. It calls
``ProteinIngestionService`` (the same atomic, idempotent ingestion path used by
the single-protein endpoint) once per item and records each item's outcome in
its own committed row. One failing item never aborts the job.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.exceptions import ExternalIntegrationError
from app.domain.enums import BatchItemStatus, BatchJobStatus
from app.models.batch import BatchJobItem
from app.modules.proteins.service import (
    IngestionPersistenceError,
    InvalidAccessionError,
    ProteinIngestionService,
    ProteinNormalizationError,
    ProteinNotFoundError,
)
from app.pipelines.ingestion.protein_ingestion import ProteinIngestionPipeline
from app.repositories.batch_repository import BatchRepository

__all__ = ["BatchRunner"]


def _now() -> datetime:
    return datetime.now(UTC)


class BatchRunner:
    """Executes the pending items of one batch job with isolated error handling."""

    def __init__(self, session: Session, pipeline: ProteinIngestionPipeline) -> None:
        self._session = session
        self._pipeline = pipeline
        self._repo = BatchRepository(session)

    async def run(self, batch_id: str) -> None:
        job = self._repo.get_by_id(batch_id)
        if job is None:
            return
        # Single-scheduler decision: only the caller that atomically moves the
        # job from ``queued`` to ``running`` executes it. A second scheduler (for
        # example a concurrent retry) cannot duplicate the work. Terminal jobs
        # and already-running jobs are never restarted.
        if not self._repo.try_claim_job(batch_id, _now()):
            return
        self._session.commit()
        self._session.expire_all()
        job = self._repo.get_by_id(batch_id)
        if job is None:
            return

        service = ProteinIngestionService(session=self._session, pipeline=self._pipeline)

        while True:
            # Refresh to observe a cooperative cancellation request.
            self._session.refresh(job)
            if job.cancel_requested:
                self._cancel_remaining(batch_id)
                break

            item = self._claim_next_item(batch_id)
            if item is None:
                break

            try:
                result = await service.ingest_accession(item.item_key)
                item.status = BatchItemStatus.COMPLETED.value
                item.error_code = None
                item.error_message = None
                item.retryable = False
                item.result_payload = {
                    "protein_id": result.protein_id,
                    "accession": result.accession,
                    "ingestion_status": _ingestion_status(result),
                    "snapshot_created": result.snapshot_created,
                    "retrieved_at": result.retrieved_at.isoformat(),
                }
            except (
                InvalidAccessionError,
                ProteinNotFoundError,
                ProteinNormalizationError,
            ) as exc:
                # Permanent input/scientific errors: not retryable.
                item.status = BatchItemStatus.FAILED.value
                item.retryable = False
                item.error_code = exc.code
                item.error_message = exc.message
            except (ExternalIntegrationError, IngestionPersistenceError) as exc:
                # Transient upstream/persistence failures: retryable.
                item.status = BatchItemStatus.FAILED.value
                item.retryable = True
                item.error_code = exc.code
                item.error_message = exc.message
            except Exception:
                # Never leak internal details to the client; keep the item
                # isolated and retryable.
                item.status = BatchItemStatus.FAILED.value
                item.retryable = True
                item.error_code = "ITEM_EXECUTION_ERROR"
                item.error_message = "The item could not be processed."
            finally:
                item.finished_at = _now()
                self._session.commit()
                self._repo.recalculate_counts(batch_id)
                self._session.commit()

        self._finalize(batch_id)

    # ------------------------------------------------------------------
    # Internal
    # ------------------------------------------------------------------
    def _cancel_remaining(self, batch_id: str) -> None:
        now = _now()
        for item in self._repo.list_pending_items(batch_id):
            item.status = BatchItemStatus.CANCELLED.value
            item.finished_at = now
        self._session.commit()

    def _claim_next_item(self, batch_id: str) -> BatchJobItem | None:
        """Atomically claim the next still-pending item, or return ``None``."""
        now = _now()
        while True:
            pending = self._repo.list_pending_items(batch_id)
            if not pending:
                return None
            for candidate in pending:
                if self._repo.claim_item(candidate.id, now):
                    self._session.commit()
                    self._session.expire_all()
                    return self._repo.get_item(candidate.id)
            # Every visible pending item was claimed by a concurrent runner;
            # refresh before re-checking so we never spin on stale rows.
            self._session.expire_all()

    def _finalize(self, batch_id: str) -> None:
        # Re-query with a row lock (PostgreSQL) and ``populate_existing`` so a
        # cancellation that arrived after the last loop refresh is observed
        # before choosing a final state. SQLite ignores FOR UPDATE but still
        # serializes writers at the database level.
        job = self._repo.get_by_id_for_update(batch_id)
        if job is None:
            return

        if job.cancel_requested:
            # Cancellation wins over completion; make sure any item the runner
            # did not reach is recorded as cancelled, not silently left pending.
            self._cancel_remaining(batch_id)
            job = self._repo.get_by_id_for_update(batch_id)
            if job is None:
                return

        job = self._repo.recalculate_counts(batch_id)
        if job is None:
            return

        total = job.total_items
        completed = job.completed_items
        failed = job.failed_items
        skipped = job.skipped_items
        resolved = completed + failed + skipped

        if job.cancel_requested:
            job.status = BatchJobStatus.CANCELLED.value
        elif total == 0:
            job.status = BatchJobStatus.COMPLETED.value
        elif resolved < total:
            # Unfinished work remains (e.g. a concurrent cancellation or
            # interrupted item). Never claim completion.
            return
        elif failed == total:
            job.status = BatchJobStatus.FAILED.value
        elif failed > 0:
            # Partial success: successful items are preserved.
            job.status = BatchJobStatus.COMPLETED_WITH_ERRORS.value
        else:
            job.status = BatchJobStatus.COMPLETED.value

        job.completed_at = _now()
        self._session.commit()


def _ingestion_status(result: object) -> str:
    if getattr(result, "created", False):
        return "created"
    if getattr(result, "updated", False):
        return "updated"
    return "unchanged"