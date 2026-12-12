"""Protein API endpoints."""

from fastapi import APIRouter, Depends, Query

from app.api.deps import (
    get_literature_service,
    get_protein_ingestion_service,
    get_protein_repository,
    get_protein_search_service,
)
from app.core.exceptions import NotFoundError
from app.modules.literature.service import LiteratureService
from app.modules.proteins.service import (
    IngestionResult,
    ProteinIngestionService,
    ProteinSearchService,
)
from app.repositories.protein_repository import ProteinRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.protein import (
    IngestionStatus,
    ProteinIngestionRequest,
    ProteinIngestionResponse,
    ProteinRead,
    ProteinSearchCandidate,
    ProteinSearchRequest,
    ProteinSearchResponse,
)
from app.schemas.publication import ProteinPublicationRead

router = APIRouter(prefix="/proteins", tags=["proteins"])


@router.get(
    "",
    response_model=PaginatedResponse[ProteinRead],
    summary="List proteins stored in the repository",
)
def list_proteins(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    repo: ProteinRepository = Depends(get_protein_repository),
) -> PaginatedResponse[ProteinRead]:
    """List persisted proteins (deterministic order, no external retrieval)."""
    items, total = repo.list_paginated(limit=limit, offset=offset)
    return PaginatedResponse[ProteinRead](
        items=[ProteinRead.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/search",
    response_model=ProteinSearchResponse,
    responses={502: {"model": ErrorResponse}},
    summary="Search persisted proteins and surface non-persisted external candidates",
)
async def search_proteins(
    payload: ProteinSearchRequest,
    service: ProteinSearchService = Depends(get_protein_search_service),
) -> ProteinSearchResponse:
    """Search proteins without persisting anything.

    Persisted matches are returned as ``items``. When the local store yields no
    match, the external UniProt index is consulted and its matches are returned
    as non-persisted ``external_candidates`` (they have no internal identity and
    are never written to the database).
    """
    outcome = await service.search(
        query=payload.query,
        organism=payload.organism,
        limit=payload.limit,
        offset=payload.offset,
    )
    return ProteinSearchResponse(
        items=[ProteinRead.model_validate(protein) for protein in outcome.proteins],
        total=outcome.total,
        limit=payload.limit,
        offset=payload.offset,
        external_candidates=[
            ProteinSearchCandidate(
                source=candidate.source,
                accession=candidate.accession,
                name=candidate.name,
                organism=candidate.organism,
                sequence_length=candidate.sequence_length,
                sequence_checksum=candidate.sequence_checksum,
            )
            for candidate in outcome.candidates
        ],
    )


@router.post(
    "/ingest",
    response_model=ProteinIngestionResponse,
    responses={
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Retrieve and persist one protein by external accession",
)
async def ingest_protein(
    payload: ProteinIngestionRequest,
    service: ProteinIngestionService = Depends(get_protein_ingestion_service),
) -> ProteinIngestionResponse:
    """Retrieve one accession from its source and persist it atomically.

    Delegates entirely to the P2 Phase 2A :class:`ProteinIngestionService`
    (retrieval → normalization → persistence → source snapshot). The route
    neither commits nor rolls back and never re-implements persistence.
    """
    result = await service.ingest_accession(payload.accession)
    return ProteinIngestionResponse(
        protein_id=result.protein_id,
        accession=result.accession,
        status=_ingestion_status(result),
        snapshot_created=result.snapshot_created,
        retrieved_at=result.retrieved_at,
    )


@router.get(
    "/{protein_id}",
    response_model=ProteinRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get protein by internal ID",
)
def get_protein(
    protein_id: str,
    repo: ProteinRepository = Depends(get_protein_repository),
) -> ProteinRead:
    """Fetch a persisted protein by internal UUID (no external retrieval)."""
    protein = repo.get_by_id(protein_id)
    if protein is None:
        raise NotFoundError("Protein", protein_id)
    return ProteinRead.model_validate(protein)


@router.get(
    "/{protein_id}/publications",
    response_model=PaginatedResponse[ProteinPublicationRead],
    responses={404: {"model": ErrorResponse}},
    summary="List persisted candidate publications associated with a protein",
)
def list_protein_publications(
    protein_id: str,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    service: LiteratureService = Depends(get_literature_service),
) -> PaginatedResponse[ProteinPublicationRead]:
    """Return paginated candidate publications with first-discovery provenance."""
    pairs, total = service.list_protein_publications(
        protein_id=protein_id, limit=limit, offset=offset
    )
    items = [
        ProteinPublicationRead(
            id=pub.id,
            external_id=pub.external_id,
            title=pub.title,
            authors=pub.authors,
            journal=pub.journal,
            publication_date=pub.publication_date,
            doi=pub.doi,
            abstract=pub.abstract,
            source_url=pub.source_url,
            protein_id=assoc.protein_id,
            publication_id=assoc.publication_id,
            source_name=assoc.source_name,
            query_text=assoc.query_text,
            source_snapshot_id=assoc.source_snapshot_id,
            retrieved_at=assoc.retrieved_at,
        )
        for assoc, pub in pairs
    ]
    return PaginatedResponse[ProteinPublicationRead](
        items=items, total=total, limit=limit, offset=offset
    )


def _ingestion_status(result: IngestionResult) -> IngestionStatus:
    if result.created:
        return IngestionStatus.CREATED
    if result.updated:
        return IngestionStatus.UPDATED
    return IngestionStatus.UNCHANGED
