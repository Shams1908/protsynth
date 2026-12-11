"""ProcessingRun repository: auditable retrieval/extraction attempts."""

from typing import Any

from sqlalchemy.orm import Session

from app.domain.enums import RunStatus
from app.models.processing_run import ProcessingRun
from app.repositories.base import BaseRepository


class ProcessingRunRepository(BaseRepository[ProcessingRun]):
    """Data access layer for processing runs."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, ProcessingRun)

    def create(
        self,
        *,
        run_type: str,
        dossier_id: str | None = None,
        input_payload: dict[str, Any] | None = None,
        model_name: str | None = None,
        prompt_version: str | None = None,
        algorithm_version: str | None = None,
    ) -> ProcessingRun:
        run = ProcessingRun(
            dossier_id=dossier_id,
            run_type=run_type,
            status=RunStatus.QUEUED.value,
            input_payload=input_payload,
            model_name=model_name,
            prompt_version=prompt_version,
            algorithm_version=algorithm_version,
        )
        return self.add(run)
