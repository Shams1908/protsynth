"""Dossier retrieval API endpoints.

Retrieval only. Dossier generation, AI synthesis, review, and evidence
extraction are intentionally out of scope for this phase.
"""

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_dossier_repository
from app.core.exceptions import NotFoundError
from app.repositories.dossier_repository import DossierRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.dossier import DossierDetailRead, DossierEvidenceRead, DossierRead

router = APIRouter(prefix="/dossiers", tags=["dossiers"])


@router.get(
    "",
    response_model=PaginatedResponse[DossierRead],
    summary="List research dossiers",
)
def list_dossiers(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    protein_id: str | None = Query(
        default=None,
        description="Optional internal protein UUID filter.",
    ),
    repo: DossierRepository = Depends(get_dossier_repository),
) -> PaginatedResponse[DossierRead]:
    """List persisted dossiers (deterministic order; no evidence loading).

    An optional ``protein_id`` scopes the listing to one persisted protein.
    """
    items, total = repo.list_paginated(limit=limit, offset=offset, protein_id=protein_id)
    return PaginatedResponse[DossierRead](
        items=[DossierRead.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{dossier_id}",
    response_model=DossierDetailRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get dossier by internal ID with its evidence references",
)
def get_dossier(
    dossier_id: str,
    repo: DossierRepository = Depends(get_dossier_repository),
) -> DossierDetailRead:
    """Fetch a dossier and its linked evidence references (two scoped queries)."""
    dossier = repo.get_by_id(dossier_id)
    if dossier is None:
        raise NotFoundError("Dossier", dossier_id)

    links = repo.list_evidence(dossier_id)
    detail = DossierRead.model_validate(dossier)
    return DossierDetailRead(
        **detail.model_dump(),
        evidence=[DossierEvidenceRead.model_validate(link) for link in links],
    )
