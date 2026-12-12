"""ProteinPublication association ORM model.

Links a canonical Protein target to a candidate Publication discovered via a
literature provider, preserving first-discovery retrieval provenance.
"""

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint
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

    protein: Mapped["Protein"] = relationship("Protein")
    publication: Mapped["Publication"] = relationship("Publication")
    source_snapshot: Mapped["SourceSnapshot | None"] = relationship("SourceSnapshot")
