"""Structure API endpoints."""

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_structure_coordinate_service, get_structure_repository
from app.core.exceptions import NotFoundError
from app.modules.structures.service import StructureCoordinateService
from app.repositories.structure_repository import StructureRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.structure import StructureCoordinatesRead, StructureRead

router = APIRouter(prefix="/structures", tags=["structures"])


@router.get(
    "",
    response_model=PaginatedResponse[StructureRead],
    summary="List persisted structures",
)
def list_structures(
    protein_id: str | None = Query(
        default=None,
        description="Optional internal protein UUID filter.",
    ),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    repo: StructureRepository = Depends(get_structure_repository),
) -> PaginatedResponse[StructureRead]:
    """List persisted structures (deterministic order; optional protein scope)."""
    items, total = repo.list_paginated(limit=limit, offset=offset, protein_id=protein_id)
    return PaginatedResponse[StructureRead](
        items=[StructureRead.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{structure_id}",
    response_model=StructureRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get structure by internal ID",
)
def get_structure(
    structure_id: str,
    repo: StructureRepository = Depends(get_structure_repository),
) -> StructureRead:
    structure = repo.get_by_id(structure_id)
    if structure is None:
        raise NotFoundError("Structure", structure_id)
    return StructureRead.model_validate(structure)


@router.get(
    "/{structure_id}/coordinates",
    response_model=StructureCoordinatesRead,
    responses={
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        504: {"model": ErrorResponse},
    },
    summary="Retrieve backend-mediated coordinates for a persisted structure",
)
async def get_structure_coordinates(
    structure_id: str,
    service: StructureCoordinateService = Depends(get_structure_coordinate_service),
) -> StructureCoordinatesRead:
    """Resolve the persisted structure's PDB id and retrieve coordinates via RCSB.

    The external identifier is taken from the persisted record; the request never
    carries an arbitrary URL.
    """
    return await service.get_coordinates(structure_id)