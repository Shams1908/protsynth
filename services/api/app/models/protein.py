"""Protein domain ORM model."""

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.construct import Construct
    from app.models.residue_mapping import ResidueMapping
    from app.models.structure import Structure


class Protein(Base):
    """Canonical protein target record supporting arbitrary proteins."""

    __tablename__ = "proteins"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    accession: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    organism: Mapped[str | None] = mapped_column(String(255), index=True, nullable=True)
    sequence: Mapped[str | None] = mapped_column(Text, nullable=True)
    sequence_length: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gene_names: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    annotations: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    source: Mapped[str] = mapped_column(String(64), default="unknown", nullable=False)
    # Additive (Evidence Engine foundation): checksum of the canonical sequence
    # and when the record was retrieved from its source. Nullable by design.
    sequence_checksum: Mapped[str | None] = mapped_column(String(128), nullable=True)
    retrieved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )

    constructs: Mapped[list["Construct"]] = relationship(
        "Construct", back_populates="protein", cascade="all, delete-orphan"
    )
    structures: Mapped[list["Structure"]] = relationship(
        "Structure", back_populates="protein", cascade="all, delete-orphan"
    )
    residue_mappings: Mapped[list["ResidueMapping"]] = relationship(
        "ResidueMapping", back_populates="protein", cascade="all, delete-orphan"
    )
