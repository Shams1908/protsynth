"""Deterministic experimental evidence extraction and researcher review services (LIT-3B)."""

from __future__ import annotations

from dataclasses import dataclass

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, ProtSynthError, ReviewConflictError
from app.models.evidence import Evidence
from app.models.extraction import ExtractionRun
from app.modules.review.service import ANONYMOUS_REVIEWER
from app.pipelines.extraction.deterministic_extractor import (
    EXTRACTOR_VERSION,
    extract_claims_from_paragraph,
)
from app.pipelines.extraction.fingerprinting import compute_claim_fingerprint
from app.pipelines.extraction.selector import (
    DEFAULT_SELECTED_SECTION_TYPES,
    select_candidate_paragraphs,
)
from app.pipelines.extraction.span_verifier import verify_paragraph_span
from app.repositories.evidence_repository import EvidenceRepository
from app.repositories.extraction_repository import ExtractionRepository
from app.repositories.protein_repository import ProteinRepository
from app.repositories.publication_repository import PublicationRepository
from app.repositories.review_record_repository import ReviewRecordRepository
from app.schemas.evidence import (
    EvidenceDetailRead,
    EvidenceReviewHistoryEntryRead,
    EvidenceReviewRequest,
    EvidenceSourceRead,
    ExtractionRunRead,
    validate_structured_payload,
)


class InvalidEvidencePayloadError(ProtSynthError):
    """Raised when a structured claim payload or corrected payload fails validation."""

    def __init__(self, message: str) -> None:
        super().__init__(
            code="INVALID_EVIDENCE_PAYLOAD",
            message=message,
            status_code=422,
            details={},
        )


@dataclass(frozen=True)
class ExtractionBatchOutcome:
    run: ExtractionRun
    claims_created: int
    claims_reused: int
    sources_attached: int
    evidence_items: list[Evidence]


class ExtractionService:
    """Orchestrates deterministic extraction runs with atomic claim/source persistence."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.protein_repo = ProteinRepository(session)
        self.publication_repo = PublicationRepository(session)
        self.extraction_repo = ExtractionRepository(session)
        self.evidence_repo = EvidenceRepository(session)

    def extract_for_protein_publication(
        self,
        *,
        protein_id: str,
        publication_id: str,
        full_text_version_number: int | None = None,
        selected_section_types: list[str] | None = None,
    ) -> ExtractionBatchOutcome:
        """Run deterministic extraction over a persisted immutable full-text version."""
        protein = self.protein_repo.get_by_id(protein_id)
        if protein is None:
            raise NotFoundError("Protein", protein_id)

        publication = self.publication_repo.get_by_id(publication_id)
        if publication is None:
            raise NotFoundError("Publication", publication_id)

        association = self.publication_repo.get_association(protein_id, publication_id)
        if association is None:
            raise NotFoundError("ProteinPublication", f"{protein_id}:{publication_id}")

        ft_version = self.publication_repo.get_full_text_version(
            publication_id, version_number=full_text_version_number, load_tree=True
        )
        if ft_version is None:
            raise NotFoundError("PublicationFullTextVersion", publication_id)

        section_types = (
            [s.strip().lower() for s in selected_section_types if s and s.strip()]
            if selected_section_types
            else list(DEFAULT_SELECTED_SECTION_TYPES)
        )
        candidates = select_candidate_paragraphs(ft_version, selected_section_types=section_types)

        # Phase 1: Create & transition ExtractionRun to 'running' and commit so any
        # subsequent failure preserves a durable failed ExtractionRun audit record.
        run = self.extraction_repo.create_run(
            protein_id=protein.id,
            publication_id=publication.id,
            full_text_version_id=ft_version.id,
            extractor_type="deterministic_rule",
            extractor_version=EXTRACTOR_VERSION,
            selected_section_types=section_types,
        )
        self.extraction_repo.transition_to_running(run, input_paragraph_count=len(candidates))
        self.session.commit()
        run_id = run.id

        # Phase 2: Extract, verify spans, deduplicate, and persist claims + sources atomically.
        claims_created = 0
        claims_reused = 0
        sources_attached = 0
        touched_evidence: list[Evidence] = []
        seen_evidence_ids: set[str] = set()
        paragraphs_by_id = {c.paragraph.id: c.paragraph for c in candidates}

        try:
            with self.session.begin_nested():
                for candidate in candidates:
                    extracted_list = extract_claims_from_paragraph(candidate, protein)
                    for item in extracted_list:
                        validated_payload = validate_structured_payload(
                            item.claim_category, item.structured_payload
                        )
                        para = paragraphs_by_id[item.paragraph_id]
                        verify_paragraph_span(
                            paragraph_text=para.text,
                            quote_text=item.quote_text,
                            quote_char_start=item.quote_char_start,
                            quote_char_end=item.quote_char_end,
                        )
                        fingerprint = compute_claim_fingerprint(
                            entity_type="protein",
                            entity_id=protein.id,
                            claim_category=item.claim_category,
                            assertion_mode=item.assertion_mode,
                            structured_payload=validated_payload,
                        )
                        evidence, created = self.evidence_repo.get_or_create_extracted(
                            entity_type="protein",
                            entity_id=protein.id,
                            publication_id=publication.id,
                            extraction_run_id=run_id,
                            evidence_type=item.evidence_type,
                            claim_category=item.claim_category,
                            extracted_claim=item.extracted_claim,
                            source_excerpt=item.quote_text,
                            structured_payload=validated_payload,
                            assertion_mode=item.assertion_mode,
                            claim_fingerprint=fingerprint,
                            confidence=item.confidence,
                            provenance={
                                "extractor_type": "deterministic_rule",
                                "extractor_version": EXTRACTOR_VERSION,
                                "full_text_version_id": ft_version.id,
                                "source_snapshot_id": ft_version.source_snapshot_id,
                            },
                        )
                        if created:
                            claims_created += 1
                        else:
                            claims_reused += 1

                        _, src_created = self.extraction_repo.attach_source(
                            evidence_id=evidence.id,
                            extraction_run_id=run_id,
                            publication_id=publication.id,
                            full_text_version_id=ft_version.id,
                            paragraph_id=para.id,
                            source_snapshot_id=ft_version.source_snapshot_id,
                            quote_text=item.quote_text,
                            quote_char_start=item.quote_char_start,
                            quote_char_end=item.quote_char_end,
                        )
                        if src_created:
                            sources_attached += 1

                        if evidence.id not in seen_evidence_ids:
                            seen_evidence_ids.add(evidence.id)
                            touched_evidence.append(evidence)

                live_run = self.extraction_repo.get_by_id(run_id)
                assert live_run is not None
                self.extraction_repo.complete_run(
                    live_run, claims_created=claims_created, claims_reused=claims_reused
                )
            self.session.commit()
        except Exception as exc:
            self.session.rollback()
            failed_run = self.extraction_repo.get_by_id(run_id)
            if failed_run is not None and failed_run.status not in ("completed", "failed"):
                self.extraction_repo.fail_run(
                    failed_run,
                    error_code=type(exc).__name__,
                    error_message=str(exc),
                )
                self.session.commit()
            raise

        completed_run = self.extraction_repo.get_by_id(run_id)
        assert completed_run is not None
        return ExtractionBatchOutcome(
            run=completed_run,
            claims_created=claims_created,
            claims_reused=claims_reused,
            sources_attached=sources_attached,
            evidence_items=touched_evidence,
        )

    def list_runs_for_protein(
        self, *, protein_id: str, limit: int = 20, offset: int = 0
    ) -> tuple[list[ExtractionRun], int]:
        protein = self.protein_repo.get_by_id(protein_id)
        if protein is None:
            raise NotFoundError("Protein", protein_id)
        return self.extraction_repo.list_runs_for_protein(protein_id, limit=limit, offset=offset)


class EvidenceService:
    """Coordinates enriched Evidence detail retrieval and append-only human review."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.evidence_repo = EvidenceRepository(session)
        self.review_repo = ReviewRecordRepository(session)

    def get_detail(self, evidence_id: str) -> EvidenceDetailRead:
        evidence = self.evidence_repo.get_detail_by_id(evidence_id)
        if evidence is None:
            raise NotFoundError("Evidence", evidence_id)
        history = self.review_repo.list_for_entity("evidence", evidence_id)
        return self._serialize_detail(evidence, history)

    def review_evidence(
        self, evidence_id: str, request: EvidenceReviewRequest
    ) -> EvidenceDetailRead:
        evidence = self.evidence_repo.get_detail_by_id(evidence_id)
        if evidence is None:
            raise NotFoundError("Evidence", evidence_id)

        if evidence.version != request.expected_version:
            raise ReviewConflictError(
                evidence_id, expected=request.expected_version, actual=evidence.version
            )

        validated_correction: dict[str, object] | None = None
        if request.corrected_payload is not None:
            category = evidence.claim_category or "other"
            try:
                validated_correction = validate_structured_payload(
                    category,
                    request.corrected_payload,  # type: ignore[arg-type]
                )
            except (ValidationError, ValueError) as exc:
                raise InvalidEvidencePayloadError(str(exc)) from exc

        reviewer = (request.reviewer or "").strip() or ANONYMOUS_REVIEWER
        previous_status = evidence.verification_status

        try:
            updated = self.evidence_repo.atomic_apply_review_update(
                evidence_id=evidence.id,
                expected_version=request.expected_version,
                new_status=request.decision,
                corrected_payload=validated_correction,
            )
            if not updated:
                self.session.rollback()
                current = self.evidence_repo.get_by_id(evidence.id)
                actual_ver = current.version if current is not None else -1
                raise ReviewConflictError(
                    evidence_id, expected=request.expected_version, actual=actual_ver
                )

            if request.decision is not None:
                self.review_repo.add_entity_decision(
                    entity_type="evidence",
                    entity_id=evidence.id,
                    reviewer=reviewer,
                    previous_status=previous_status,
                    decision=request.decision,
                    notes=request.notes,
                )
            else:
                note_text = (
                    request.notes or ""
                ).strip() or "Structured payload correction applied."
                self.review_repo.add_entity_annotation(
                    entity_type="evidence",
                    entity_id=evidence.id,
                    reviewer=reviewer,
                    current_status=previous_status,
                    notes=note_text,
                )

            self.session.commit()
            self.session.expire_all()
        except ReviewConflictError:
            raise
        except Exception:
            self.session.rollback()
            raise

        refreshed = self.evidence_repo.get_detail_by_id(evidence_id)
        assert refreshed is not None
        history = self.review_repo.list_for_entity("evidence", evidence_id)
        return self._serialize_detail(refreshed, history)

    def _serialize_detail(self, evidence: Evidence, history: list[object]) -> EvidenceDetailRead:
        sources: list[EvidenceSourceRead] = []
        for src in evidence.sources:
            para = src.paragraph
            sec = para.section if para is not None else None
            sources.append(
                EvidenceSourceRead(
                    id=src.id,
                    evidence_id=src.evidence_id,
                    extraction_run_id=src.extraction_run_id,
                    publication_id=src.publication_id,
                    full_text_version_id=src.full_text_version_id,
                    paragraph_id=src.paragraph_id,
                    source_snapshot_id=src.source_snapshot_id,
                    quote_text=src.quote_text,
                    quote_char_start=src.quote_char_start,
                    quote_char_end=src.quote_char_end,
                    paragraph_text=para.text if para is not None else None,
                    paragraph_key=para.paragraph_key if para is not None else None,
                    section_path=sec.section_path if sec is not None else None,
                    section_type=sec.section_type if sec is not None else None,
                    section_heading=sec.heading if sec is not None else None,
                    created_at=src.created_at,
                )
            )

        return EvidenceDetailRead(
            id=evidence.id,
            entity_type=evidence.entity_type,
            entity_id=evidence.entity_id,
            publication_id=evidence.publication_id,
            evidence_type=evidence.evidence_type,
            extracted_claim=evidence.extracted_claim,
            source_excerpt=evidence.source_excerpt,
            confidence=evidence.confidence,
            verification_status=evidence.verification_status,  # type: ignore[arg-type]
            provenance=evidence.provenance,
            extraction_run_id=evidence.extraction_run_id,
            claim_category=evidence.claim_category,  # type: ignore[arg-type]
            structured_payload=evidence.structured_payload,
            corrected_payload=evidence.corrected_payload,
            assertion_mode=evidence.assertion_mode,  # type: ignore[arg-type]
            claim_fingerprint=evidence.claim_fingerprint,
            version=evidence.version,
            source_count=len(sources),
            created_at=evidence.created_at,
            extraction_run=(
                ExtractionRunRead.model_validate(evidence.extraction_run)
                if evidence.extraction_run is not None
                else None
            ),
            sources=sources,
            review_history=[EvidenceReviewHistoryEntryRead.model_validate(r) for r in history],
        )
