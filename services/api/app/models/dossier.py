"""Dossier domain ORM models.

A ``Dossier`` groups a research question and the evidence set that answers it.
``DossierEvidence`` is the explicit, unique many-to-many link between a dossier
and the evidence records in its evidence set.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.domain.enums import DossierStatus


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Dossier(Base):
    """A research dossier: one research question about one protein."""

    __tablename__ = "dossiers"
    __table_args__ = (
        # One dossier per (protein, research question). A partial unique index
        # keeps the guarantee scoped to protein-bound dossiers; a null-protein
        # scope (if ever supported) is intentionally left unconstrained.
        Index(
            "uq_dossiers_protein_question",
            "protein_id",
            "research_question",
            unique=True,
            sqlite_where=text("protein_id IS NOT NULL"),
            postgresql_where=text("protein_id IS NOT NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    protein_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="CASCADE"), index=True, nullable=False
    )
    research_question: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default=DossierStatus.OPEN.value, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


class DossierEvidence(Base):
    """Append-only link between a dossier and a single evidence record."""

    __tablename__ = "dossier_evidence"
    __table_args__ = (UniqueConstraint("dossier_id", "evidence_id", name="uq_dossier_evidence"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    dossier_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dossiers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    evidence_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("evidence.id", ondelete="CASCADE"), index=True, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
