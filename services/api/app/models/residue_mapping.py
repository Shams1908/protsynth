"""ResidueMapping domain ORM model."""

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.construct import Construct
    from app.models.protein import Protein
    from app.models.structure import Structure


class ResidueMapping(Base):
    """Deterministic residue-level mapping between protein, construct, and 3D structure."""

    __tablename__ = "residue_mappings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    protein_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="CASCADE"), index=True, nullable=False
    )
    construct_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("constructs.id", ondelete="SET NULL"), index=True, nullable=True
    )
    structure_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("structures.id", ondelete="SET NULL"), index=True, nullable=True
    )
    source_residue: Mapped[int] = mapped_column(Integer, nullable=False)
    target_residue: Mapped[int] = mapped_column(Integer, nullable=False)
    mapping_method: Mapped[str] = mapped_column(String(64), nullable=False)
    # Additive (Evidence Engine foundation): every residue position must be
    # attributable to an explicit coordinate frame. Nullable only because the
    # columns are added to an existing table.
    source_coordinate_system: Mapped[str | None] = mapped_column(String(32), nullable=True)
    target_coordinate_system: Mapped[str | None] = mapped_column(String(32), nullable=True)
    chain_id: Mapped[str | None] = mapped_column(String(16), nullable=True)
    insertion_code: Mapped[str | None] = mapped_column(String(8), nullable=True)
    reference_sequence_checksum: Mapped[str | None] = mapped_column(String(128), nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    verification_status: Mapped[str] = mapped_column(
        String(32), index=True, default="unverified", nullable=False
    )

    protein: Mapped["Protein"] = relationship("Protein", back_populates="residue_mappings")
    construct: Mapped["Construct | None"] = relationship(
        "Construct", back_populates="residue_mappings"
    )
    structure: Mapped["Structure | None"] = relationship(
        "Structure", back_populates="residue_mappings"
    )
