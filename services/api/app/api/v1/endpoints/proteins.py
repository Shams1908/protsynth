"""Protein API endpoints."""

from fastapi import APIRouter, Depends, Query

from app.api.deps import (
    get_extraction_service,
    get_literature_service,
    get_protein_ingestion_service,
    get_protein_repository,
    get_protein_search_service,
)
from app.core.exceptions import NotFoundError
from app.modules.evidence.service import ExtractionService
from app.modules.literature.service import LiteratureService
from app.modules.proteins.service import (
    IngestionResult,
    ProteinIngestionService,
    ProteinSearchService,
)
from app.repositories.protein_repository import ProteinRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.evidence import (
    EvidenceRead,
    ExtractEvidenceRequest,
    ExtractEvidenceResponse,
    ExtractionRunRead,
)
from app.schemas.protein import (
    IngestionStatus,
    ProteinIngestionRequest,
    ProteinIngestionResponse,
    ProteinRead,
    ProteinSearchCandidate,
    ProteinSearchRequest,
    ProteinSearchResponse,
)
from app.schemas.publication import (
    ProteinPublicationRead,
    RelevanceAssessmentRequest,
    RelevanceAssessmentResponse,
    RelevanceSignalRead,
    RelevanceTier,
)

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


def _serialize_protein_publication(
    service: LiteratureService,
    assoc: object,
    pub: object,
) -> ProteinPublicationRead:
    from app.models.protein_publication import ProteinPublication
    from app.models.publication import Publication

    assert isinstance(assoc, ProteinPublication)
    assert isinstance(pub, Publication)
    latest_ver = service.publication_repo.get_latest_full_text_version(pub.id, load_tree=False)
    latest_attempt = service.publication_repo.get_latest_retrieval_attempt(pub.id)
    signals = (
        [RelevanceSignalRead.model_validate(s) for s in assoc.relevance_signals]
        if assoc.relevance_signals is not None
        else None
    )
    return ProteinPublicationRead(
        id=pub.id,
        external_id=pub.external_id,
        title=pub.title,
        authors=pub.authors,
        journal=pub.journal,
        publication_date=pub.publication_date,
        doi=pub.doi,
        abstract=pub.abstract,
        source_url=pub.source_url,
        pmcid=pub.pmcid,
        is_open_access=pub.is_open_access,
        in_epmc=pub.in_epmc,
        keywords=pub.keywords,
        protein_id=assoc.protein_id,
        publication_id=assoc.publication_id,
        source_name=assoc.source_name,
        query_text=assoc.query_text,
        source_snapshot_id=assoc.source_snapshot_id,
        retrieved_at=assoc.retrieved_at,
        relevance_tier=assoc.relevance_tier,  # type: ignore[arg-type]
        relevance_score=assoc.relevance_score,
        relevance_signals=signals,
        relevance_rule_version=assoc.relevance_rule_version,
        relevance_assessed_at=assoc.relevance_assessed_at,
        latest_full_text_version_number=(
            latest_ver.version_number if latest_ver is not None else None
        ),
        latest_retrieval_outcome=(
            latest_attempt.outcome if latest_attempt is not None else None
        ),
    )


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
    relevance_tier: RelevanceTier | None = Query(default=None),
    service: LiteratureService = Depends(get_literature_service),
) -> PaginatedResponse[ProteinPublicationRead]:
    """Return paginated candidate publications with provenance and heuristic relevance."""
    pairs, total = service.list_protein_publications(
        protein_id=protein_id,
        limit=limit,
        offset=offset,
        relevance_tier=relevance_tier,
    )
    items = [_serialize_protein_publication(service, assoc, pub) for assoc, pub in pairs]
    return PaginatedResponse[ProteinPublicationRead](
        items=items, total=total, limit=limit, offset=offset
    )


@router.post(
    "/{protein_id}/publications/assess-relevance",
    response_model=RelevanceAssessmentResponse,
    responses={404: {"model": ErrorResponse}},
    summary="Run deterministic heuristic relevance assessment for linked publications",
)
def assess_protein_publications_relevance(
    protein_id: str,
    payload: RelevanceAssessmentRequest | None = None,
    service: LiteratureService = Depends(get_literature_service),
) -> RelevanceAssessmentResponse:
    """Deterministically assess or reassess linked candidate publications (zero LLM calls)."""
    req = payload or RelevanceAssessmentRequest()
    outcome = service.assess_protein_publications_relevance(
        protein_id=protein_id, force=req.force
    )
    items = [_serialize_protein_publication(service, assoc, pub) for assoc, pub in outcome.pairs]
    return RelevanceAssessmentResponse(
        protein_id=outcome.protein_id,
        rule_version=outcome.rule_version,
        assessed_count=outcome.assessed_count,
        skipped_count=outcome.skipped_count,
        items=items,
    )


@router.post(
    "/{protein_id}/publications/{publication_id}/extract-evidence",
    response_model=ExtractEvidenceResponse,
    responses={404: {"model": ErrorResponse}},
    summary="Run deterministic experimental evidence extraction on a publication full text",
)
def extract_evidence_from_publication(
    protein_id: str,
    publication_id: str,
    payload: ExtractEvidenceRequest | None = None,
    service: ExtractionService = Depends(get_extraction_service),
) -> ExtractEvidenceResponse:
    req = payload or ExtractEvidenceRequest()
    outcome = service.extract_for_protein_publication(
        protein_id=protein_id,
        publication_id=publication_id,
        full_text_version_number=req.full_text_version_number,
        selected_section_types=req.selected_section_types,
    )
    return ExtractEvidenceResponse(
        run=ExtractionRunRead.model_validate(outcome.run),
        claims_created=outcome.claims_created,
        claims_reused=outcome.claims_reused,
        sources_attached=outcome.sources_attached,
        items=[EvidenceRead.model_validate(ev) for ev in outcome.evidence_items],
    )


@router.get(
    "/{protein_id}/extraction-runs",
    response_model=PaginatedResponse[ExtractionRunRead],
    responses={404: {"model": ErrorResponse}},
    summary="List deterministic extraction run history for a protein",
)
def list_protein_extraction_runs(
    protein_id: str,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    service: ExtractionService = Depends(get_extraction_service),
) -> PaginatedResponse[ExtractionRunRead]:
    runs, total = service.list_runs_for_protein(
        protein_id=protein_id, limit=limit, offset=offset
    )
    return PaginatedResponse[ExtractionRunRead](
        items=[ExtractionRunRead.model_validate(r) for r in runs],
        total=total,
        limit=limit,
        offset=offset,
    )


def _ingestion_status(result: IngestionResult) -> IngestionStatus:
    if result.created:
        return IngestionStatus.CREATED
    if result.updated:
        return IngestionStatus.UPDATED
    return IngestionStatus.UNCHANGED
