"""Publication domain ORM model."""

import uuid
from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import JSON, Boolean, Date, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.construct import Construct
    from app.models.evidence import Evidence


class Publication(Base):
    """Scientific publication record for provenance tracking."""

    __tablename__ = "publications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    external_id: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    authors: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    journal: Mapped[str | None] = mapped_column(String(255), nullable=True)
    publication_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    doi: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    abstract: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Additive (LIT-2): Europe PMC accessibility & keyword metadata (null-only backfill).
    pmcid: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    is_open_access: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    in_epmc: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    keywords: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)

    constructs: Mapped[list["Construct"]] = relationship(
        "Construct", back_populates="source_publication"
    )
    evidence_items: Mapped[list["Evidence"]] = relationship(
        "Evidence", back_populates="publication"
    )
