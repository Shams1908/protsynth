"""Literature discovery, publication, and full-text API endpoints (LIT-1 & LIT-2)."""

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_literature_service
from app.models.publication_full_text import PublicationFullTextVersion
from app.modules.literature.service import LiteratureService
from app.schemas.common import ErrorResponse
from app.schemas.publication import (
    FullTextAttemptRead,
    FullTextHistoryRead,
    FullTextRetrievalRequest,
    FullTextRetrievalResponse,
    LiteratureSearchRequest,
    LiteratureSearchResponse,
    PublicationFullTextVersionRead,
    PublicationFullTextVersionSummaryRead,
    PublicationParagraphRead,
    PublicationRead,
    PublicationSectionRead,
)

router = APIRouter(tags=["literature"])


def _serialize_version(
    version: PublicationFullTextVersion,
    *,
    section_type: str | None = None,
) -> PublicationFullTextVersionRead:
    sections = list(version.sections)
    paragraphs = list(version.paragraphs)
    if section_type is not None:
        target = section_type.strip().lower()
        sections = [s for s in sections if s.section_type == target]
        allowed_sec_ids = {s.id for s in sections}
        paragraphs = [p for p in paragraphs if p.section_id in allowed_sec_ids]

    return PublicationFullTextVersionRead(
        id=version.id,
        publication_id=version.publication_id,
        version_number=version.version_number,
        source_snapshot_id=version.source_snapshot_id,
        pmcid=version.pmcid,
        source_name=version.source_name,
        content_hash=version.content_hash,
        parser_version=version.parser_version,
        license_url=version.license_url,
        license_text=version.license_text,
        copyright_statement=version.copyright_statement,
        retrieved_at=version.retrieved_at,
        created_at=version.created_at,
        tables=version.tables,
        figures=version.figures,
        references=version.references,
        sections=[PublicationSectionRead.model_validate(s) for s in sections],
        paragraphs=[PublicationParagraphRead.model_validate(p) for p in paragraphs],
    )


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


@router.post(
    "/publications/{publication_id}/full-text",
    response_model=FullTextRetrievalResponse,
    responses={
        404: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        504: {"model": ErrorResponse},
    },
    summary="Retrieve and version open-access JATS XML full text for a publication",
)
async def retrieve_publication_full_text(
    publication_id: str,
    payload: FullTextRetrievalRequest | None = None,
    service: LiteratureService = Depends(get_literature_service),
) -> FullTextRetrievalResponse:
    req = payload or FullTextRetrievalRequest()
    outcome = await service.retrieve_full_text(
        publication_id=publication_id, force=req.force
    )
    return FullTextRetrievalResponse(
        attempt=(
            FullTextAttemptRead.model_validate(outcome.attempt)
            if outcome.attempt is not None
            else None
        ),
        version=(
            _serialize_version(outcome.version) if outcome.version is not None else None
        ),
        used_cached_version=outcome.used_cached_version,
    )


@router.get(
    "/publications/{publication_id}/full-text",
    response_model=PublicationFullTextVersionRead,
    responses={404: {"model": ErrorResponse}},
    summary="Read a persisted immutable full-text version (latest by default)",
)
def get_publication_full_text(
    publication_id: str,
    version: int | None = Query(default=None, ge=1),
    section_type: str | None = Query(default=None),
    service: LiteratureService = Depends(get_literature_service),
) -> PublicationFullTextVersionRead:
    ft_version = service.get_full_text_version(
        publication_id=publication_id, version_number=version
    )
    return _serialize_version(ft_version, section_type=section_type)


@router.get(
    "/publications/{publication_id}/full-text/versions",
    response_model=FullTextHistoryRead,
    responses={404: {"model": ErrorResponse}},
    summary="List immutable full-text version summaries and retrieval-attempt audit history",
)
def get_publication_full_text_history(
    publication_id: str,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    service: LiteratureService = Depends(get_literature_service),
) -> FullTextHistoryRead:
    versions, attempts = service.get_full_text_history(
        publication_id=publication_id, limit=limit, offset=offset
    )
    return FullTextHistoryRead(
        publication_id=publication_id,
        versions=[PublicationFullTextVersionSummaryRead.model_validate(v) for v in versions],
        attempts=[FullTextAttemptRead.model_validate(a) for a in attempts],
    )
