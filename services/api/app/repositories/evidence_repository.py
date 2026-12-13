"""Evidence repository (P2 + LIT-3B).

Evidence is a polymorphic claim-level record associated to an entity through its
existing ``(entity_type, entity_id)`` columns (indexed by ``ix_evidence_entity``).
"""

from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.evidence import Evidence
from app.models.extraction import EvidenceSource
from app.models.publication_full_text import PublicationParagraph
from app.repositories.base import BaseRepository

__all__ = ["EvidenceRepository"]


class EvidenceRepository(BaseRepository[Evidence]):
    """Data access layer for Evidence records."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Evidence)

    def list_by_entity(
        self,
        entity_type: str,
        entity_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Evidence], int]:
        """Return evidence genuinely associated with ``(entity_type, entity_id)``."""
        filters = [
            Evidence.entity_type == entity_type,
            Evidence.entity_id == entity_id,
        ]
        total = self.session.scalar(select(func.count()).select_from(Evidence).where(*filters))
        stmt = select(Evidence).where(*filters).order_by(Evidence.id).limit(limit).offset(offset)
        return list(self.session.scalars(stmt).all()), int(total or 0)

    def get_by_fingerprint(
        self, entity_type: str, entity_id: str, claim_fingerprint: str
    ) -> Evidence | None:
        stmt = select(Evidence).where(
            Evidence.entity_type == entity_type,
            Evidence.entity_id == entity_id,
            Evidence.claim_fingerprint == claim_fingerprint,
        )
        return self.session.scalar(stmt)

    def get_detail_by_id(self, evidence_id: str) -> Evidence | None:
        """Load Evidence with extraction_run, sources, paragraphs, and sections (no N+1)."""
        stmt = (
            select(Evidence)
            .where(Evidence.id == evidence_id)
            .options(
                selectinload(Evidence.extraction_run),
                selectinload(Evidence.sources)
                .selectinload(EvidenceSource.paragraph)
                .selectinload(PublicationParagraph.section),
            )
        )
        return self.session.scalar(stmt)

    def get_or_create_extracted(
        self,
        *,
        entity_type: str,
        entity_id: str,
        publication_id: str,
        extraction_run_id: str,
        evidence_type: str,
        claim_category: str,
        extracted_claim: str,
        source_excerpt: str,
        structured_payload: dict[str, Any],
        assertion_mode: str,
        claim_fingerprint: str,
        confidence: float | None,
        provenance: dict[str, Any],
    ) -> tuple[Evidence, bool]:
        """Return ``(evidence, created)`` deduplicating by entity and fingerprint."""
        existing = self.get_by_fingerprint(entity_type, entity_id, claim_fingerprint)
        if existing is not None:
            return existing, False

        evidence = Evidence(
            entity_type=entity_type,
            entity_id=entity_id,
            publication_id=publication_id,
            extraction_run_id=extraction_run_id,
            evidence_type=evidence_type,
            claim_category=claim_category,
            extracted_claim=extracted_claim,
            source_excerpt=source_excerpt,
            structured_payload=structured_payload,
            assertion_mode=assertion_mode,
            claim_fingerprint=claim_fingerprint,
            confidence=confidence,
            verification_status="unverified",
            provenance=provenance,
            version=0,
        )
        try:
            with self.session.begin_nested():
                self.session.add(evidence)
                self.session.flush()
            return evidence, True
        except IntegrityError:
            winner = self.get_by_fingerprint(entity_type, entity_id, claim_fingerprint)
            if winner is None:
                raise
            return winner, False

    def atomic_apply_review_update(
        self,
        *,
        evidence_id: str,
        expected_version: int,
        new_status: str | None = None,
        corrected_payload: dict[str, Any] | None = None,
    ) -> bool:
        """Atomically update Evidence only if ``version == expected_version``."""
        values: dict[str, Any] = {"version": Evidence.version + 1}
        if new_status is not None:
            values["verification_status"] = new_status
        if corrected_payload is not None:
            values["corrected_payload"] = corrected_payload

        stmt = (
            update(Evidence)
            .where(Evidence.id == evidence_id, Evidence.version == expected_version)
            .values(**values)
        )
        result = self.session.execute(stmt)
        return int(result.rowcount or 0) == 1
