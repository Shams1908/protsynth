"""Evidence API endpoints (compatibly extended in LIT-3B with detail sources & review)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_evidence_service
from app.core.exceptions import UnsupportedEntityTypeError
from app.modules.evidence.service import EvidenceService
from app.repositories.evidence_repository import EvidenceRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.evidence import (
    EvidenceDetailRead,
    EvidenceRead,
    EvidenceReviewRequest,
)

router = APIRouter(prefix="/evidence", tags=["evidence"])

#: Entity types whose evidence associations are represented in the schema.
SUPPORTED_EVIDENCE_ENTITY_TYPES = ("protein",)


@router.get(
    "",
    response_model=PaginatedResponse[EvidenceRead],
    responses={422: {"model": ErrorResponse}},
    summary="List claim-level evidence for a supported persisted entity",
)
def list_evidence(
    entity_type: str = Query(
        ...,
        min_length=1,
        description="Entity discriminator, e.g. 'protein'.",
    ),
    entity_id: str = Query(
        ...,
        min_length=1,
        description="Internal UUID of the associated persisted entity.",
    ),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[EvidenceRead]:
    """Return only evidence genuinely associated with the requested entity."""
    normalized_type = entity_type.strip().lower()
    if normalized_type not in SUPPORTED_EVIDENCE_ENTITY_TYPES:
        raise UnsupportedEntityTypeError(entity_type, list(SUPPORTED_EVIDENCE_ENTITY_TYPES))

    repo = EvidenceRepository(db)
    items, total = repo.list_by_entity(
        normalized_type, entity_id, limit=limit, offset=offset
    )
    return PaginatedResponse[EvidenceRead](
        items=[EvidenceRead.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{evidence_id}",
    response_model=EvidenceDetailRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get claim-level evidence by internal ID with sources and review history",
)
def get_evidence(
    evidence_id: str,
    service: EvidenceService = Depends(get_evidence_service),
) -> EvidenceDetailRead:
    return service.get_detail(evidence_id)


@router.post(
    "/{evidence_id}/review",
    response_model=EvidenceDetailRead,
    responses={
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
    },
    summary="Verify, reject, dispute, annotate, or correct an evidence claim",
)
def review_evidence(
    evidence_id: str,
    payload: EvidenceReviewRequest,
    service: EvidenceService = Depends(get_evidence_service),
) -> EvidenceDetailRead:
    return service.review_evidence(evidence_id, payload)
