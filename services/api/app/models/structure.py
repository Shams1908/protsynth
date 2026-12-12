"""Structure domain ORM model."""

import uuid
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.construct import Construct
    from app.models.protein import Protein
    from app.models.residue_mapping import ResidueMapping


class Structure(Base):
    """Experimental or predicted 3D structure associated with a protein (and optional construct).

    `structure_type` must explicitly distinguish 'experimental' from 'predicted'.
    """

    __tablename__ = "structures"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    protein_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="CASCADE"), index=True, nullable=False
    )
    construct_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("constructs.id", ondelete="SET NULL"), index=True, nullable=True
    )
    pdb_id: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    structure_type: Mapped[str] = mapped_column(
        String(32), index=True, nullable=False, default="unknown"
    )
    experimental_method: Mapped[str | None] = mapped_column(String(128), nullable=True)
    resolution: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(64), default="unknown", nullable=False)
    chain_id: Mapped[str | None] = mapped_column(String(16), nullable=True)
    sequence_coverage: Mapped[float | None] = mapped_column(Float, nullable=True)
    structure_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Additive (Evidence Engine foundation): free-form provenance. Nullable.
    provenance: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    protein: Mapped["Protein"] = relationship("Protein", back_populates="structures")
    construct: Mapped["Construct | None"] = relationship("Construct", back_populates="structures")
    residue_mappings: Mapped[list["ResidueMapping"]] = relationship(
        "ResidueMapping", back_populates="structure"
    )
