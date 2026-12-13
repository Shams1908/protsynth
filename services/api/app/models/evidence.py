"""Evidence domain ORM model (extended in LIT-3B for structured experimental claims)."""

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.extraction import EvidenceSource, ExtractionRun
    from app.models.publication import Publication


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Evidence(Base):
    """Claim-level scientific evidence with explicit provenance, confidence, and verification."""

    __tablename__ = "evidence"
    __table_args__ = (
        Index("ix_evidence_entity", "entity_type", "entity_id"),
        CheckConstraint(
            "claim_category IS NULL OR claim_category IN "
            "('construct', 'mutation', 'expression_host', 'experimental_condition', 'other')",
            name="ck_evidence_claim_category",
        ),
        CheckConstraint(
            "assertion_mode IN ('explicit', 'inferred')",
            name="ck_evidence_assertion_mode",
        ),
        Index(
            "uq_evidence_entity_fingerprint",
            "entity_type",
            "entity_id",
            "claim_fingerprint",
            unique=True,
            sqlite_where=text("claim_fingerprint IS NOT NULL"),
            postgresql_where=text("claim_fingerprint IS NOT NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(36), nullable=False)
    publication_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("publications.id", ondelete="SET NULL"), index=True, nullable=True
    )
    evidence_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    extracted_claim: Mapped[str] = mapped_column(Text, nullable=False)
    source_excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    verification_status: Mapped[str] = mapped_column(
        String(32), index=True, default="unverified", nullable=False
    )
    provenance: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    # Additive (LIT-3B): structured experimental evidence, deduplication & review locking.
    extraction_run_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("extraction_runs.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    claim_category: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    structured_payload: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    corrected_payload: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    assertion_mode: Mapped[str] = mapped_column(
        String(16), index=True, default="explicit", server_default="explicit", nullable=False
    )
    claim_fingerprint: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=True
    )

    publication: Mapped["Publication | None"] = relationship(
        "Publication", back_populates="evidence_items"
    )
    extraction_run: Mapped["ExtractionRun | None"] = relationship("ExtractionRun")
    sources: Mapped[list["EvidenceSource"]] = relationship(
        "EvidenceSource",
        back_populates="evidence",
        cascade="all, delete-orphan",
        order_by="EvidenceSource.created_at",
    )
