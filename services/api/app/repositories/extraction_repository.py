"""ExtractionRun and EvidenceSource repository with terminal-run immutability (LIT-3B)."""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.extraction import EvidenceSource, ExtractionRun
from app.repositories.base import BaseRepository

_TERMINAL_RUN_STATUSES = frozenset({"completed", "failed"})


class ExtractionRepository(BaseRepository[ExtractionRun]):
    """Data access layer for ExtractionRun lifecycle and immutable EvidenceSource spans."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, ExtractionRun)

    def create_run(
        self,
        *,
        protein_id: str,
        publication_id: str,
        full_text_version_id: str,
        extractor_type: str,
        extractor_version: str,
        selected_section_types: list[str],
        model_name: str | None = None,
        prompt_version: str | None = None,
    ) -> ExtractionRun:
        run = ExtractionRun(
            protein_id=protein_id,
            publication_id=publication_id,
            full_text_version_id=full_text_version_id,
            status="queued",
            extractor_type=extractor_type,
            extractor_version=extractor_version,
            model_name=model_name,
            prompt_version=prompt_version,
            selected_section_types=list(selected_section_types),
            input_paragraph_count=0,
            claims_created=0,
            claims_reused=0,
        )
        return self.add(run)

    def transition_to_running(
        self, run: ExtractionRun, *, input_paragraph_count: int
    ) -> ExtractionRun:
        if run.status != "queued":
            raise ValueError(f"Cannot transition ExtractionRun from '{run.status}' to 'running'.")
        run.status = "running"
        run.input_paragraph_count = input_paragraph_count
        run.started_at = datetime.now(UTC)
        self.session.flush()
        return run

    def complete_run(
        self, run: ExtractionRun, *, claims_created: int, claims_reused: int
    ) -> ExtractionRun:
        if run.status in _TERMINAL_RUN_STATUSES or run.status != "running":
            raise ValueError(f"Cannot transition ExtractionRun from '{run.status}' to 'completed'.")
        run.status = "completed"
        run.claims_created = claims_created
        run.claims_reused = claims_reused
        run.finished_at = datetime.now(UTC)
        self.session.flush()
        return run

    def fail_run(
        self, run: ExtractionRun, *, error_code: str, error_message: str
    ) -> ExtractionRun:
        if run.status in _TERMINAL_RUN_STATUSES:
            raise ValueError(f"Terminal ExtractionRun '{run.id}' ({run.status}) is immutable.")
        run.status = "failed"
        run.error_code = error_code[:64]
        run.error_message = error_message
        run.finished_at = datetime.now(UTC)
        self.session.flush()
        return run

    def list_runs_for_protein(
        self, protein_id: str, limit: int = 20, offset: int = 0
    ) -> tuple[list[ExtractionRun], int]:
        total = (
            self.session.scalar(
                select(func.count())
                .select_from(ExtractionRun)
                .where(ExtractionRun.protein_id == protein_id)
            )
            or 0
        )
        stmt = (
            select(ExtractionRun)
            .where(ExtractionRun.protein_id == protein_id)
            .order_by(ExtractionRun.created_at.desc(), ExtractionRun.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total)

    def get_source_span(
        self,
        *,
        evidence_id: str,
        full_text_version_id: str,
        paragraph_id: str,
        quote_char_start: int,
        quote_char_end: int,
    ) -> EvidenceSource | None:
        stmt = select(EvidenceSource).where(
            EvidenceSource.evidence_id == evidence_id,
            EvidenceSource.full_text_version_id == full_text_version_id,
            EvidenceSource.paragraph_id == paragraph_id,
            EvidenceSource.quote_char_start == quote_char_start,
            EvidenceSource.quote_char_end == quote_char_end,
        )
        return self.session.scalar(stmt)

    def attach_source(
        self,
        *,
        evidence_id: str,
        extraction_run_id: str | None,
        publication_id: str,
        full_text_version_id: str,
        paragraph_id: str,
        source_snapshot_id: str,
        quote_text: str,
        quote_char_start: int,
        quote_char_end: int,
    ) -> tuple[EvidenceSource, bool]:
        """Attach an immutable EvidenceSource span idempotently (no duplicate spans)."""
        existing = self.get_source_span(
            evidence_id=evidence_id,
            full_text_version_id=full_text_version_id,
            paragraph_id=paragraph_id,
            quote_char_start=quote_char_start,
            quote_char_end=quote_char_end,
        )
        if existing is not None:
            return existing, False

        source = EvidenceSource(
            evidence_id=evidence_id,
            extraction_run_id=extraction_run_id,
            publication_id=publication_id,
            full_text_version_id=full_text_version_id,
            paragraph_id=paragraph_id,
            source_snapshot_id=source_snapshot_id,
            quote_text=quote_text,
            quote_char_start=quote_char_start,
            quote_char_end=quote_char_end,
        )
        try:
            with self.session.begin_nested():
                self.session.add(source)
                self.session.flush()
            return source, True
        except IntegrityError:
            winner = self.get_source_span(
                evidence_id=evidence_id,
                full_text_version_id=full_text_version_id,
                paragraph_id=paragraph_id,
                quote_char_start=quote_char_start,
                quote_char_end=quote_char_end,
            )
            if winner is None:
                raise
            return winner, False
