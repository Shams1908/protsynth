"""ExtractionRun and EvidenceSource ORM models (LIT-3B).

Enforces DB-level provenance integrity:
- ExtractionRun binds (protein_id, publication_id, full_text_version_id) with a composite FK
  guaranteeing full_text_version_id belongs to publication_id.
- EvidenceSource binds (evidence_id, full_text_version_id, publication_id, source_snapshot_id,
  paragraph_id) with composite FKs guaranteeing:
    1. paragraph_id belongs to full_text_version_id
    2. full_text_version_id belongs to publication_id and source_snapshot_id
  plus CHECK constraints for non-empty quote_text and valid offsets.
"""

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.evidence import Evidence
    from app.models.protein import Protein
    from app.models.publication import Publication
    from app.models.publication_full_text import PublicationFullTextVersion, PublicationParagraph
    from app.models.source_snapshot import SourceSnapshot


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ExtractionRun(Base):
    """Auditable record of one deterministic extraction attempt against a full-text version."""

    __tablename__ = "extraction_runs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed')",
            name="ck_extraction_runs_status",
        ),
        CheckConstraint(
            "extractor_type IN ('deterministic_rule')",
            name="ck_extraction_runs_extractor_type",
        ),
        UniqueConstraint(
            "id", "publication_id", "full_text_version_id", name="uq_extraction_runs_id_pub_ver"
        ),
        ForeignKeyConstraint(
            ["full_text_version_id", "publication_id"],
            ["publication_full_text_versions.id", "publication_full_text_versions.publication_id"],
            name="fk_extraction_runs_ver_pub",
            ondelete="RESTRICT",
        ),
        Index("ix_extraction_runs_protein_created", "protein_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    protein_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="CASCADE"), index=True, nullable=False
    )
    publication_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("publications.id", ondelete="CASCADE"), index=True, nullable=False
    )
    full_text_version_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), index=True, default="queued", nullable=False)
    extractor_type: Mapped[str] = mapped_column(
        String(32), default="deterministic_rule", nullable=False
    )
    extractor_version: Mapped[str] = mapped_column(String(64), nullable=False)
    model_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    prompt_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    selected_section_types: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    input_paragraph_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    claims_created: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    claims_reused: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    protein: Mapped["Protein"] = relationship("Protein")
    publication: Mapped["Publication"] = relationship("Publication")
    full_text_version: Mapped["PublicationFullTextVersion"] = relationship(
        "PublicationFullTextVersion",
        primaryjoin="ExtractionRun.full_text_version_id == PublicationFullTextVersion.id",
        foreign_keys="[ExtractionRun.full_text_version_id]",
        overlaps="publication",
    )


class EvidenceSource(Base):
    """Immutable verbatim paragraph-span grounding linking Evidence to an immutable full-text."""

    __tablename__ = "evidence_sources"
    __table_args__ = (
        CheckConstraint("length(trim(quote_text)) > 0", name="ck_ev_sources_quote_nonempty"),
        CheckConstraint("quote_char_start >= 0", name="ck_ev_sources_start_nonneg"),
        CheckConstraint("quote_char_end > quote_char_start", name="ck_ev_sources_end_gt_start"),
        UniqueConstraint(
            "evidence_id",
            "full_text_version_id",
            "paragraph_id",
            "quote_char_start",
            "quote_char_end",
            name="uq_ev_sources_span",
        ),
        ForeignKeyConstraint(
            ["paragraph_id", "full_text_version_id"],
            ["publication_paragraphs.id", "publication_paragraphs.full_text_version_id"],
            name="fk_ev_sources_para_same_ver",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["full_text_version_id", "publication_id", "source_snapshot_id"],
            [
                "publication_full_text_versions.id",
                "publication_full_text_versions.publication_id",
                "publication_full_text_versions.source_snapshot_id",
            ],
            name="fk_ev_sources_ver_pub_snap",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["extraction_run_id", "publication_id", "full_text_version_id"],
            [
                "extraction_runs.id",
                "extraction_runs.publication_id",
                "extraction_runs.full_text_version_id",
            ],
            name="fk_ev_sources_run_pub_ver",
            ondelete="RESTRICT",
        ),
        Index("ix_ev_sources_evidence_id", "evidence_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    evidence_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("evidence.id", ondelete="CASCADE"), nullable=False
    )
    extraction_run_id: Mapped[str | None] = mapped_column(
        String(36),
        index=True,
        nullable=True,
    )
    publication_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    full_text_version_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    paragraph_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    source_snapshot_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    quote_text: Mapped[str] = mapped_column(Text, nullable=False)
    quote_char_start: Mapped[int] = mapped_column(Integer, nullable=False)
    quote_char_end: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    evidence: Mapped["Evidence"] = relationship("Evidence", back_populates="sources")
    paragraph: Mapped["PublicationParagraph"] = relationship(
        "PublicationParagraph",
        primaryjoin="EvidenceSource.paragraph_id == PublicationParagraph.id",
        foreign_keys="[EvidenceSource.paragraph_id]",
    )
    source_snapshot: Mapped["SourceSnapshot"] = relationship(
        "SourceSnapshot",
        primaryjoin="EvidenceSource.source_snapshot_id == SourceSnapshot.id",
        foreign_keys="[EvidenceSource.source_snapshot_id]",
    )
