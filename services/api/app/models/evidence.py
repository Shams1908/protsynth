"""Evidence domain ORM model."""

import uuid
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, Float, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.publication import Publication


class Evidence(Base):
    """Claim-level scientific evidence with explicit provenance, confidence, and verification."""

    __tablename__ = "evidence"
    __table_args__ = (Index("ix_evidence_entity", "entity_type", "entity_id"),)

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

    publication: Mapped["Publication | None"] = relationship(
        "Publication", back_populates="evidence_items"
    )
