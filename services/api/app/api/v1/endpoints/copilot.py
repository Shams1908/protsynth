"""Research Copilot query endpoint (BL-09).

This is a thin, conversational alias over the same evidence-grounded synthesis
service used by ``POST /api/v1/synthesis``; there is a single orchestration path,
not a parallel one.
"""

from fastapi import APIRouter, Depends

from app.api.deps import get_synthesis_service
from app.modules.synthesis.service import SynthesisService, synthesis_to_read
from app.schemas.common import ErrorResponse
from app.schemas.synthesis import SynthesisRead, SynthesisRequest

router = APIRouter(prefix="/copilot", tags=["copilot"])


@router.post(
    "/query",
    response_model=SynthesisRead,
    responses={
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
        504: {"model": ErrorResponse},
    },
    summary="Ask the research copilot a question scoped to a protein or dossier",
)
async def copilot_query(
    payload: SynthesisRequest,
    service: SynthesisService = Depends(get_synthesis_service),
) -> SynthesisRead:
    run = await service.synthesize(payload)
    return synthesis_to_read(run)