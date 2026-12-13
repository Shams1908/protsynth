"""ProteinPublication association ORM model.

Links a canonical Protein target to a candidate Publication discovered via a
literature provider, preserving first-discovery retrieval provenance.
"""

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, DateTime, Float, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.protein import Protein
    from app.models.publication import Publication
    from app.models.source_snapshot import SourceSnapshot


class ProteinPublication(Base):
    """Many-to-many association between a protein and a candidate publication."""

    __tablename__ = "protein_publications"
    __table_args__ = (
        UniqueConstraint("protein_id", "publication_id", name="uq_protein_publications_pair"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    protein_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="CASCADE"), index=True, nullable=False
    )
    publication_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("publications.id", ondelete="CASCADE"), index=True, nullable=False
    )
    source_name: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    query_text: Mapped[str] = mapped_column(Text, nullable=False)
    source_snapshot_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("source_snapshots.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    # Additive (LIT-2): deterministic heuristic relevance & dual-hash staleness tracking.
    # Never overwrites first-discovery provenance columns above.
    relevance_tier: Mapped[str] = mapped_column(
        String(16), index=True, default="unassessed", server_default="unassessed", nullable=False
    )
    relevance_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    relevance_signals: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
    relevance_rule_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    protein_metadata_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    publication_metadata_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    relevance_assessed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    protein: Mapped["Protein"] = relationship("Protein")
    publication: Mapped["Publication"] = relationship("Publication")
    source_snapshot: Mapped["SourceSnapshot | None"] = relationship("SourceSnapshot")
