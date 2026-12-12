"""Literature discovery and publication API endpoints (LIT-1)."""

from fastapi import APIRouter, Depends

from app.api.deps import get_literature_service
from app.modules.literature.service import LiteratureService
from app.schemas.common import ErrorResponse
from app.schemas.publication import (
    LiteratureSearchRequest,
    LiteratureSearchResponse,
    PublicationRead,
)

router = APIRouter(tags=["literature"])


@router.post(
    "/literature/search",
    response_model=LiteratureSearchResponse,
    responses={
        404: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        504: {"model": ErrorResponse},
    },
    summary="Discover and persist candidate publications for a protein via Europe PMC",
)
async def search_literature(
    payload: LiteratureSearchRequest,
    service: LiteratureService = Depends(get_literature_service),
) -> LiteratureSearchResponse:
    outcome = await service.search_and_persist(
        protein_id=payload.protein_id,
        additional_terms=payload.additional_terms,
        include_organism=payload.include_organism,
        page_size=payload.page_size,
        cursor_mark=payload.cursor_mark,
    )
    return LiteratureSearchResponse(
        protein_id=outcome.protein_id,
        source=outcome.source,
        query_text=outcome.query_text,
        source_snapshot_id=outcome.source_snapshot_id,
        retrieved_at=outcome.retrieved_at,
        hit_count=outcome.hit_count,
        next_cursor_mark=outcome.next_cursor_mark,
        created_publications=outcome.created_publications,
        linked_publications=outcome.linked_publications,
        items=[PublicationRead.model_validate(pub) for pub in outcome.publications],
    )


@router.get(
    "/publications/{publication_id}",
    response_model=PublicationRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get a persisted publication by internal ID",
)
def get_publication(
    publication_id: str,
    service: LiteratureService = Depends(get_literature_service),
) -> PublicationRead:
    publication = service.get_publication(publication_id)
    return PublicationRead.model_validate(publication)
