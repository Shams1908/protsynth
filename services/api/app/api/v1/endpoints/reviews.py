"""Human review API endpoints (BL-11)."""

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import get_review_service
from app.domain.enums import ReviewStatus
from app.modules.review.service import ReviewService
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.review import (
    ReviewAnnotationRequest,
    ReviewDecisionRequest,
    ReviewDetailRead,
    ReviewHistoryEntryRead,
    ReviewItemRead,
)

router = APIRouter(prefix="/reviews", tags=["reviews"])


@router.get(
    "",
    response_model=PaginatedResponse[ReviewItemRead],
    summary="List findings awaiting or recorded with a review decision",
)
def list_reviews(
    review_status: ReviewStatus | None = Query(
        default=ReviewStatus.PENDING,
        description="Filter by current review status (defaults to pending).",
    ),
    dossier_id: str | None = Query(default=None, description="Optional dossier UUID filter."),
    protein_id: str | None = Query(default=None, description="Optional protein UUID filter."),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    service: ReviewService = Depends(get_review_service),
) -> PaginatedResponse[ReviewItemRead]:
    items, total = service.list_items(
        review_status=review_status.value if review_status else None,
        dossier_id=dossier_id,
        protein_id=protein_id,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse[ReviewItemRead](
        items=items, total=total, limit=limit, offset=offset
    )


@router.get(
    "/{finding_id}",
    response_model=ReviewDetailRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get a review item with its original finding, evidence and history",
)
def get_review(
    finding_id: str,
    service: ReviewService = Depends(get_review_service),
) -> ReviewDetailRead:
    return service.get_detail(finding_id)


@router.post(
    "/{finding_id}/decision",
    response_model=ReviewDetailRead,
    responses={
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
    },
    summary="Record a researcher decision (append-only)",
)
def submit_decision(
    finding_id: str,
    payload: ReviewDecisionRequest,
    service: ReviewService = Depends(get_review_service),
) -> ReviewDetailRead:
    return service.decide(finding_id, payload)


@router.post(
    "/{finding_id}/annotations",
    response_model=ReviewHistoryEntryRead,
    status_code=status.HTTP_201_CREATED,
    responses={404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    summary="Append a reviewer annotation without changing the decision state",
)
def submit_annotation(
    finding_id: str,
    payload: ReviewAnnotationRequest,
    service: ReviewService = Depends(get_review_service),
) -> ReviewHistoryEntryRead:
    return service.annotate(finding_id, payload)