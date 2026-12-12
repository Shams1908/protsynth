"""SequenceComparison domain ORM model.

A ``SequenceComparison`` is a reproducible record of one deterministic
pairwise sequence comparison. It stores the *inputs* by reference
(persisted protein ids and/or input sequence checksums), the alignment
configuration, the algorithm/version identifier, and the immutable result
payload produced by the P3 ``SequenceComparer``. The API and frontend never
recompute or approximate the alignment; they render this stored result.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class SequenceComparison(Base):
    """A persisted, reproducible deterministic sequence comparison."""

    __tablename__ = "sequence_comparisons"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    query_protein_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="SET NULL"), index=True, nullable=True
    )
    target_protein_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("proteins.id", ondelete="SET NULL"), index=True, nullable=True
    )
    query_sequence_checksum: Mapped[str | None] = mapped_column(String(128), nullable=True)
    target_sequence_checksum: Mapped[str | None] = mapped_column(String(128), nullable=True)
    query_length: Mapped[int] = mapped_column(Integer, nullable=False)
    target_length: Mapped[int] = mapped_column(Integer, nullable=False)
    query_coordinate_system: Mapped[str | None] = mapped_column(String(32), nullable=True)
    target_coordinate_system: Mapped[str | None] = mapped_column(String(32), nullable=True)
    algorithm: Mapped[str] = mapped_column(String(64), nullable=False)
    algorithm_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    alignment_config: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    result_payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    provenance: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    #: Indexed because comparison listings sort by creation time (newest first).
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True, nullable=False
    )
