"""Construct API endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.core.exceptions import NotFoundError
from app.models.construct import Construct
from app.repositories.base import BaseRepository
from app.schemas.common import ErrorResponse
from app.schemas.construct import ConstructRead

router = APIRouter(prefix="/constructs", tags=["constructs"])


@router.get(
    "/{construct_id}",
    response_model=ConstructRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get construct by internal ID",
)
def get_construct(construct_id: str, db: Session = Depends(get_db_session)) -> ConstructRead:
    repo = BaseRepository(db, Construct)
    construct = repo.get_by_id(construct_id)
    if construct is None:
        raise NotFoundError("Construct", construct_id)
    return ConstructRead.model_validate(construct)
