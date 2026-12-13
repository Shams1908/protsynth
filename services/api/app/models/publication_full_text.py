"""Immutable full-text version, section, paragraph, and retrieval-attempt ORM models (LIT-2).

Enforces:
- Multiple immutable full-text versions per Publication, each anchored to its own SourceSnapshot.
- Normalized PublicationSection (supports empty sections + parent-child hierarchy) and
  PublicationParagraph (ordered paragraphs with stable paragraph_key, offsets, and xref_rids).
- Composite foreign keys guaranteeing parent sections and paragraphs belong to the exact same
  full_text_version_id.
- Separate FullTextRetrievalAttempt audit log so failed/unavailable attempts never overwrite
  or corrupt previously available immutable versions.
"""

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    JSON,
    Boolean,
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
    from app.models.publication import Publication
    from app.models.source_snapshot import SourceSnapshot


def _utcnow() -> datetime:
    return datetime.now(UTC)


class PublicationFullTextVersion(Base):
    """One immutable parsed full-text version of a Publication."""

    __tablename__ = "publication_full_text_versions"
    __table_args__ = (
        UniqueConstraint(
            "publication_id", "version_number", name="uq_pub_ft_versions_pub_ver"
        ),
        UniqueConstraint(
            "publication_id", "source_snapshot_id", name="uq_pub_ft_versions_pub_snap"
        ),
        UniqueConstraint("id", "publication_id", name="uq_pub_ft_versions_id_pub"),
        UniqueConstraint(
            "id",
            "publication_id",
            "source_snapshot_id",
            name="uq_pub_ft_versions_id_pub_snap",
        ),
        Index("ix_pub_ft_versions_pub_ver", "publication_id", "version_number"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    publication_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("publications.id", ondelete="CASCADE"), index=True, nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    source_snapshot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("source_snapshots.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    pmcid: Mapped[str] = mapped_column(String(32), nullable=False)
    source_name: Mapped[str] = mapped_column(String(64), nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    parser_version: Mapped[str] = mapped_column(String(32), nullable=False)
    license_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    license_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    copyright_statement: Mapped[str | None] = mapped_column(Text, nullable=True)
    tables: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    figures: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    references: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    publication: Mapped["Publication"] = relationship("Publication")
    source_snapshot: Mapped["SourceSnapshot"] = relationship("SourceSnapshot")
    sections: Mapped[list["PublicationSection"]] = relationship(
        "PublicationSection",
        back_populates="full_text_version",
        cascade="all, delete-orphan",
        order_by="PublicationSection.section_index",
    )
    paragraphs: Mapped[list["PublicationParagraph"]] = relationship(
        "PublicationParagraph",
        back_populates="full_text_version",
        cascade="all, delete-orphan",
        order_by="PublicationParagraph.document_paragraph_index",
    )


class PublicationSection(Base):
    """Immutable structural section node belonging to one full-text version."""

    __tablename__ = "publication_sections"
    __table_args__ = (
        UniqueConstraint("id", "full_text_version_id", name="uq_pub_sections_id_ver"),
        UniqueConstraint(
            "full_text_version_id", "section_index", name="uq_pub_sections_ver_idx"
        ),
        UniqueConstraint(
            "full_text_version_id", "section_path", name="uq_pub_sections_ver_path"
        ),
        ForeignKeyConstraint(
            ["parent_section_id", "full_text_version_id"],
            ["publication_sections.id", "publication_sections.full_text_version_id"],
            name="fk_pub_sections_parent_same_ver",
            ondelete="CASCADE",
        ),
        Index("ix_pub_sections_ver_type", "full_text_version_id", "section_type"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    full_text_version_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("publication_full_text_versions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    parent_section_id: Mapped[str | None] = mapped_column(String(36), index=True, nullable=True)
    section_index: Mapped[int] = mapped_column(Integer, nullable=False)
    section_path: Mapped[str] = mapped_column(String(64), nullable=False)
    heading: Mapped[str | None] = mapped_column(Text, nullable=True)
    section_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)

    full_text_version: Mapped["PublicationFullTextVersion"] = relationship(
        "PublicationFullTextVersion", back_populates="sections"
    )
    paragraphs: Mapped[list["PublicationParagraph"]] = relationship(
        "PublicationParagraph",
        back_populates="section",
        primaryjoin=(
            "and_(PublicationSection.id == PublicationParagraph.section_id, "
            "PublicationSection.full_text_version_id == PublicationParagraph.full_text_version_id)"
        ),
        order_by="PublicationParagraph.section_paragraph_index",
        overlaps="full_text_version,paragraphs",
    )


class PublicationParagraph(Base):
    """Immutable ordered paragraph anchored to a section and full-text version."""

    __tablename__ = "publication_paragraphs"
    __table_args__ = (
        UniqueConstraint("id", "full_text_version_id", name="uq_pub_paragraphs_id_ver"),
        UniqueConstraint(
            "full_text_version_id", "paragraph_key", name="uq_pub_paragraphs_ver_key"
        ),
        UniqueConstraint(
            "full_text_version_id", "document_paragraph_index", name="uq_pub_paragraphs_ver_doc_idx"
        ),
        ForeignKeyConstraint(
            ["section_id", "full_text_version_id"],
            ["publication_sections.id", "publication_sections.full_text_version_id"],
            name="fk_pub_paragraphs_section_same_ver",
            ondelete="CASCADE",
        ),
        Index("ix_pub_paragraphs_section_order", "section_id", "section_paragraph_index"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    full_text_version_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("publication_full_text_versions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    section_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    section_paragraph_index: Mapped[int] = mapped_column(Integer, nullable=False)
    document_paragraph_index: Mapped[int] = mapped_column(Integer, nullable=False)
    paragraph_key: Mapped[str] = mapped_column(String(64), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    char_start: Mapped[int] = mapped_column(Integer, nullable=False)
    char_end: Mapped[int] = mapped_column(Integer, nullable=False)
    xref_rids: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)

    full_text_version: Mapped["PublicationFullTextVersion"] = relationship(
        "PublicationFullTextVersion",
        back_populates="paragraphs",
        overlaps="paragraphs,section",
    )
    section: Mapped["PublicationSection"] = relationship(
        "PublicationSection",
        back_populates="paragraphs",
        primaryjoin=(
            "and_(PublicationParagraph.section_id == PublicationSection.id, "
            "PublicationParagraph.full_text_version_id == PublicationSection.full_text_version_id)"
        ),
        overlaps="full_text_version,paragraphs",
    )


class FullTextRetrievalAttempt(Base):
    """Auditable log of every full-text retrieval attempt, separate from versions."""

    __tablename__ = "full_text_retrieval_attempts"
    __table_args__ = (
        Index("ix_ft_attempts_pub_time", "publication_id", "attempted_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    publication_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("publications.id", ondelete="CASCADE"), index=True, nullable=False
    )
    pmcid: Mapped[str | None] = mapped_column(String(32), nullable=True)
    source_name: Mapped[str] = mapped_column(String(64), nullable=False)
    outcome: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    is_permanent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    source_snapshot_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("source_snapshots.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    full_text_version_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("publication_full_text_versions.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    attempted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
