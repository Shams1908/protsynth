"""Batch processing API endpoints (BL-13)."""

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import get_batch_service
from app.domain.enums import BatchJobStatus
from app.models.batch import BatchJob, BatchJobItem
from app.modules.batch.service import BatchService
from app.schemas.batch import (
    BatchCreateRequest,
    BatchItemRead,
    BatchJobDetailRead,
    BatchJobRead,
)
from app.schemas.common import ErrorResponse, PaginatedResponse

router = APIRouter(prefix="/batches", tags=["batches"])


def _progress(job: BatchJob) -> float:
    if job.total_items <= 0:
        return 0.0
    processed = job.completed_items + job.failed_items + job.skipped_items
    return max(0.0, min(1.0, processed / job.total_items))


def _job_read(job: BatchJob) -> BatchJobRead:
    return BatchJobRead(
        id=job.id,
        job_type=job.job_type,
        status=job.status,
        total_items=job.total_items,
        completed_items=job.completed_items,
        failed_items=job.failed_items,
        skipped_items=job.skipped_items,
        progress=_progress(job),
        cancel_requested=job.cancel_requested,
        error_message=job.error_message,
        created_at=job.created_at,
        started_at=job.started_at,
        completed_at=job.completed_at,
    )


def _item_read(item: BatchJobItem) -> BatchItemRead:
    return BatchItemRead(
        id=item.id,
        sequence_index=item.sequence_index,
        item_key=item.item_key,
        status=item.status,
        attempts=item.attempts,
        retryable=item.retryable,
        input_payload=item.input_payload,
        result_payload=item.result_payload,
        error_code=item.error_code,
        error_message=item.error_message,
        created_at=item.created_at,
        started_at=item.started_at,
        finished_at=item.finished_at,
    )


@router.post(
    "",
    response_model=BatchJobRead,
    status_code=status.HTTP_201_CREATED,
    responses={422: {"model": ErrorResponse}},
    summary="Submit a batch of items for an existing deterministic workflow",
)
async def create_batch(
    payload: BatchCreateRequest,
    service: BatchService = Depends(get_batch_service),
) -> BatchJobRead:
    job, _created = await service.create(payload)
    return _job_read(job)


@router.get(
    "",
    response_model=PaginatedResponse[BatchJobRead],
    summary="List batch jobs newest-first",
)
def list_batches(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    status_filter: BatchJobStatus | None = Query(
        default=None, alias="status", description="Optional job status filter."
    ),
    service: BatchService = Depends(get_batch_service),
) -> PaginatedResponse[BatchJobRead]:
    jobs, total = service.list(
        limit=limit,
        offset=offset,
        status=status_filter.value if status_filter else None,
    )
    return PaginatedResponse[BatchJobRead](
        items=[_job_read(job) for job in jobs], total=total, limit=limit, offset=offset
    )


@router.get(
    "/{batch_id}",
    response_model=BatchJobDetailRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get a batch job with its item-level outcomes",
)
def get_batch(
    batch_id: str,
    service: BatchService = Depends(get_batch_service),
) -> BatchJobDetailRead:
    job, items = service.get(batch_id)
    base = _job_read(job)
    return BatchJobDetailRead(**base.model_dump(), items=[_item_read(item) for item in items])


@router.post(
    "/{batch_id}/retry",
    response_model=BatchJobRead,
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
    summary="Requeue retryable failed items (never overwrites successes)",
)
async def retry_batch(
    batch_id: str,
    service: BatchService = Depends(get_batch_service),
) -> BatchJobRead:
    job = await service.retry(batch_id)
    return _job_read(job)


@router.post(
    "/{batch_id}/cancel",
    response_model=BatchJobRead,
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
    summary="Request cancellation of a queued or running batch job",
)
async def cancel_batch(
    batch_id: str,
    service: BatchService = Depends(get_batch_service),
) -> BatchJobRead:
    job = await service.cancel(batch_id)
    return _job_read(job)