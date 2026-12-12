"""ProcessingRun repository: auditable retrieval/extraction attempts."""

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.domain.enums import RunStatus
from app.models.dossier import Dossier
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

    def list_by_type(
        self,
        run_type: str,
        *,
        protein_id: str | None = None,
        dossier_id: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[ProcessingRun], int]:
        """List runs of one type, newest first, scoped via the dossier relationship."""
        filters = [ProcessingRun.run_type == run_type]
        if dossier_id is not None:
            filters.append(ProcessingRun.dossier_id == dossier_id)
        if protein_id is not None:
            dossier_ids = select(Dossier.id).where(Dossier.protein_id == protein_id)
            filters.append(ProcessingRun.dossier_id.in_(dossier_ids))

        total = self.session.scalar(
            select(func.count()).select_from(ProcessingRun).where(*filters)
        )
        stmt = (
            select(ProcessingRun)
            .where(*filters)
            .order_by(ProcessingRun.created_at.desc(), ProcessingRun.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)

    def find_newer_same_dossier(self, run: ProcessingRun, run_type: str) -> ProcessingRun | None:
        """Return a newer run of the same type in the same dossier, if any."""
        if run.dossier_id is None:
            return None
        stmt = (
            select(ProcessingRun)
            .where(
                ProcessingRun.run_type == run_type,
                ProcessingRun.dossier_id == run.dossier_id,
                ProcessingRun.id != run.id,
                ProcessingRun.created_at >= run.created_at,
            )
            .order_by(ProcessingRun.created_at.desc(), ProcessingRun.id.desc())
        )
        candidates = list(self.session.scalars(stmt).all())
        return candidates[0] if candidates else None
