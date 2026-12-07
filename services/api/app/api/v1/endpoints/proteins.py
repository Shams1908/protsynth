"""Protein API endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.core.exceptions import EndpointNotImplementedError, NotFoundError
from app.repositories.protein_repository import ProteinRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.protein import ProteinRead, ProteinSearchRequest

router = APIRouter(prefix="/proteins", tags=["proteins"])


@router.get(
    "",
    response_model=PaginatedResponse[ProteinRead],
    summary="List proteins stored in the repository",
)
def list_proteins(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[ProteinRead]:
    repo = ProteinRepository(db)
    items, total = repo.list_paginated(limit=limit, offset=offset)
    return PaginatedResponse[ProteinRead](
        items=[ProteinRead.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/search",
    response_model=PaginatedResponse[ProteinRead],
    responses={501: {"model": ErrorResponse}},
    summary="Search arbitrary proteins across local store and external databases",
)
def search_proteins(payload: ProteinSearchRequest) -> PaginatedResponse[ProteinRead]:
    """Placeholder endpoint until UniProt/external ingestion pipelines are enabled."""
    raise EndpointNotImplementedError(
        feature="Federated protein search (UniProt + local index)",
        details={"query": payload.query, "organism": payload.organism},
    )


@router.get(
    "/{protein_id}",
    response_model=ProteinRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get protein by internal ID",
)
def get_protein(protein_id: str, db: Session = Depends(get_db_session)) -> ProteinRead:
    repo = ProteinRepository(db)
    protein = repo.get_by_id(protein_id)
    if protein is None:
        raise NotFoundError("Protein", protein_id)
    return ProteinRead.model_validate(protein)
