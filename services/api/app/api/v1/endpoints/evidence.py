"""Evidence API endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.core.exceptions import NotFoundError
from app.models.evidence import Evidence
from app.repositories.base import BaseRepository
from app.schemas.common import ErrorResponse
from app.schemas.evidence import EvidenceRead

router = APIRouter(prefix="/evidence", tags=["evidence"])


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
