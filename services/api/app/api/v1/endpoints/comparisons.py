"""Sequence comparison API endpoints (BL-12)."""

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_comparison_repository, get_sequence_comparison_service
from app.core.exceptions import NotFoundError
from app.modules.comparisons.service import SequenceComparisonService, comparison_to_read
from app.repositories.comparison_repository import SequenceComparisonRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.comparison import SequenceComparisonCreate, SequenceComparisonRead

router = APIRouter(prefix="/comparisons", tags=["comparisons"])


@router.post(
    "/sequence",
    response_model=SequenceComparisonRead,
    responses={
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
    },
    summary="Run and persist a deterministic sequence comparison",
)
def compare_sequences(
    payload: SequenceComparisonCreate,
    service: SequenceComparisonService = Depends(get_sequence_comparison_service),
) -> SequenceComparisonRead:
    """Compare two persisted proteins or explicitly supplied sequences.

    Alignment is delegated to the P3 ``SequenceComparer``; the result is stored
    with input checksums, configuration and algorithm metadata.
    """
    comparison = service.compare(payload)
    return comparison_to_read(comparison)


@router.get(
    "",
    response_model=PaginatedResponse[SequenceComparisonRead],
    summary="List persisted sequence comparisons",
)
def list_comparisons(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    protein_id: str | None = Query(
        default=None, description="Optional internal protein UUID filter."
    ),
    repo: SequenceComparisonRepository = Depends(get_comparison_repository),
) -> PaginatedResponse[SequenceComparisonRead]:
    """List stored comparisons newest-first (optionally scoped to one protein)."""
    items, total = repo.list_paginated(limit=limit, offset=offset, protein_id=protein_id)
    return PaginatedResponse[SequenceComparisonRead](
        items=[comparison_to_read(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{comparison_id}",
    response_model=SequenceComparisonRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get a persisted sequence comparison by internal ID",
)
def get_comparison(
    comparison_id: str,
    repo: SequenceComparisonRepository = Depends(get_comparison_repository),
) -> SequenceComparisonRead:
    comparison = repo.get_by_id(comparison_id)
    if comparison is None:
        raise NotFoundError("Sequence comparison", comparison_id)
    return comparison_to_read(comparison)