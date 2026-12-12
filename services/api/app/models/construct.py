"""Construct domain ORM model."""

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.protein import Protein
    from app.models.publication import Publication
    from app.models.residue_mapping import ResidueMapping
    from app.models.structure import Structure


class Construct(Base):
    """Experimentally reported protein construct (truncations, mutations, tags, outcomes)."""

    __tablename__ = "constructs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    protein_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="CASCADE"), index=True, nullable=False
    )
    construct_name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    sequence: Mapped[str | None] = mapped_column(Text, nullable=True)
    start_residue: Mapped[int | None] = mapped_column(Integer, nullable=True)
    end_residue: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mutations: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    expression_host: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    experimental_conditions: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=dict, nullable=False
    )
    reported_outcome: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_publication_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("publications.id", ondelete="SET NULL"), index=True, nullable=True
    )
    # Additive (Evidence Engine foundation): coordinate frame of the construct,
    # mapping completeness, checksum of the reference sequence, and free-form
    # provenance. All nullable because older rows predate these concepts.
    coordinate_system: Mapped[str | None] = mapped_column(String(32), nullable=True)
    reference_sequence_checksum: Mapped[str | None] = mapped_column(String(128), nullable=True)
    mapping_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    provenance: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    protein: Mapped["Protein"] = relationship("Protein", back_populates="constructs")
    source_publication: Mapped["Publication | None"] = relationship(
        "Publication", back_populates="constructs"
    )
    structures: Mapped[list["Structure"]] = relationship("Structure", back_populates="construct")
    residue_mappings: Mapped[list["ResidueMapping"]] = relationship(
        "ResidueMapping", back_populates="construct"
    )
