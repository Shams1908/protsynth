"""Evidence API endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.core.exceptions import NotFoundError, UnsupportedEntityTypeError
from app.models.evidence import Evidence
from app.repositories.base import BaseRepository
from app.repositories.evidence_repository import EvidenceRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.evidence import EvidenceRead

router = APIRouter(prefix="/evidence", tags=["evidence"])

#: Entity types whose evidence associations are represented in the schema.
#: ``protein`` is the only persisted, contract-defined relationship today; no
#: relationship is invented for constructs, structures, or dossiers.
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
    """Return only evidence genuinely associated with the requested entity.

    The ``(entity_type, entity_id)`` discriminator is the existing evidence
    relationship; unsupported entity types are rejected rather than inferred.
    """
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
    response_model=EvidenceRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get claim-level evidence by internal ID",
)
def get_evidence(evidence_id: str, db: Session = Depends(get_db_session)) -> EvidenceRead:
    repo = BaseRepository(db, Evidence)
    evidence = repo.get_by_id(evidence_id)
    if evidence is None:
        raise NotFoundError("Evidence", evidence_id)
    return EvidenceRead.model_validate(evidence)