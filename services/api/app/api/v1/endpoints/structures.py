"""Structure API endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.core.exceptions import NotFoundError
from app.models.structure import Structure
from app.repositories.base import BaseRepository
from app.schemas.common import ErrorResponse
from app.schemas.structure import StructureRead

router = APIRouter(prefix="/structures", tags=["structures"])


@router.get(
    "/{structure_id}",
    response_model=StructureRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get structure by internal ID",
)
def get_structure(structure_id: str, db: Session = Depends(get_db_session)) -> StructureRead:
    repo = BaseRepository(db, Structure)
    structure = repo.get_by_id(structure_id)
    if structure is None:
        raise NotFoundError("Structure", structure_id)
    return StructureRead.model_validate(structure)
