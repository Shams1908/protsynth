"""Evidence API endpoints (extended in LIT-3B & LIT-3C with filters, summary & review)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_evidence_service
from app.core.exceptions import UnsupportedEntityTypeError
from app.modules.evidence.service import EvidenceService
from app.repositories.evidence_repository import EvidenceRepository
from app.schemas.common import ErrorResponse, PaginatedResponse, VerificationStatus
from app.schemas.evidence import (
    ClaimCategory,
    EvidenceDetailRead,
    EvidenceRead,
    EvidenceReviewRequest,
    EvidenceSummaryRead,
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
    claim_category: ClaimCategory | None = Query(
        default=None,
        description="Optional filter by LIT-3B claim_category.",
    ),
    verification_status: VerificationStatus | None = Query(
        default=None,
        description="Optional filter by verification_status.",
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
        normalized_type,
        entity_id,
        limit=limit,
        offset=offset,
        claim_category=claim_category,
        verification_status=verification_status.value if verification_status is not None else None,
    )
    source_counts = repo.count_sources_for_ids([item.id for item in items])
    serialized = [
        EvidenceRead.model_validate(item).model_copy(
            update={"source_count": source_counts.get(item.id, 0)}
        )
        for item in items
    ]
    return PaginatedResponse[EvidenceRead](
        items=serialized,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/summary",
    response_model=EvidenceSummaryRead,
    responses={422: {"model": ErrorResponse}},
    summary="Database-aggregated evidence counts by verification status and claim category",
)
def get_evidence_summary(
    entity_type: str = Query(
        ...,
        min_length=1,
        description="Entity discriminator, e.g. 'protein'.",
    ),
    entity_id: str = Query(
        ...,
        min_length=1,
        description="Internal UUID of the associated entity.",
    ),
    db: Session = Depends(get_db_session),
) -> EvidenceSummaryRead:
    normalized_type = entity_type.strip().lower()
    if normalized_type not in SUPPORTED_EVIDENCE_ENTITY_TYPES:
        raise UnsupportedEntityTypeError(entity_type, list(SUPPORTED_EVIDENCE_ENTITY_TYPES))

    repo = EvidenceRepository(db)
    total, by_status, by_category = repo.summarize_by_entity(normalized_type, entity_id)
    return EvidenceSummaryRead(
        entity_type=normalized_type,
        entity_id=entity_id,
        total=total,
        by_verification_status=by_status,
        by_claim_category=by_category,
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
