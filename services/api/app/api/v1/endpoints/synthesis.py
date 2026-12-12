"""Evidence-grounded AI synthesis API endpoints (BL-09)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_synthesis_service
from app.core.exceptions import NotFoundError
from app.modules.synthesis.service import (
    SYNTHESIS_RUN_TYPE,
    SynthesisService,
    synthesis_to_read,
)
from app.repositories.processing_run_repository import ProcessingRunRepository
from app.schemas.common import ErrorResponse, PaginatedResponse
from app.schemas.synthesis import SynthesisRead, SynthesisRequest

router = APIRouter(prefix="/synthesis", tags=["synthesis"])


@router.post(
    "",
    response_model=SynthesisRead,
    responses={
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
        504: {"model": ErrorResponse},
    },
    summary="Generate a persisted, evidence-grounded synthesis",
)
async def create_synthesis(
    payload: SynthesisRequest,
    service: SynthesisService = Depends(get_synthesis_service),
) -> SynthesisRead:
    """Retrieve persisted evidence, synthesize, validate citations, persist, and
    create pending AI findings for human review. Provider failures are reported
    honestly; no mock output is fabricated."""
    run = await service.synthesize(payload)
    return synthesis_to_read(run)


@router.get(
    "",
    response_model=PaginatedResponse[SynthesisRead],
    summary="List persisted syntheses for a protein or dossier",
)
def list_synthesis(
    protein_id: str | None = Query(default=None, description="Optional protein UUID filter."),
    dossier_id: str | None = Query(default=None, description="Optional dossier UUID filter."),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[SynthesisRead]:
    repo = ProcessingRunRepository(db)
    runs, total = repo.list_by_type(
        SYNTHESIS_RUN_TYPE,
        protein_id=protein_id,
        dossier_id=dossier_id,
        limit=limit,
        offset=offset,
    )
    # Older syntheses for the same dossier are superseded by the newest one; the
    # flag indicates the prior result may be stale, it does not delete history.
    newest_by_dossier: dict[str, str] = {}
    for run in runs:
        if run.dossier_id and run.dossier_id not in newest_by_dossier:
            newest_by_dossier[run.dossier_id] = run.id
    items = []
    for run in runs:
        superseded = None
        if run.dossier_id:
            newest = newest_by_dossier.get(run.dossier_id)
            if newest and newest != run.id:
                superseded = newest
        items.append(synthesis_to_read(run, superseded_by=superseded))
    return PaginatedResponse[SynthesisRead](
        items=items, total=total, limit=limit, offset=offset
    )


@router.get(
    "/{synthesis_id}",
    response_model=SynthesisRead,
    responses={404: {"model": ErrorResponse}},
    summary="Get a persisted synthesis by internal ID",
)
def get_synthesis(
    synthesis_id: str,
    db: Session = Depends(get_db_session),
) -> SynthesisRead:
    repo = ProcessingRunRepository(db)
    run = repo.get_by_id(synthesis_id)
    if run is None or run.run_type != SYNTHESIS_RUN_TYPE:
        raise NotFoundError("Synthesis", synthesis_id)
    newer = repo.find_newer_same_dossier(run, SYNTHESIS_RUN_TYPE)
    return synthesis_to_read(run, superseded_by=newer.id if newer else None)