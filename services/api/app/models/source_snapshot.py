"""SourceSnapshot domain ORM model.

Immutable, append-only captures of an external source at a point in time. A new
snapshot never overwrites an older one, so historical snapshots stay comparable
(this is what enables later "source changed / corrected / retracted" checks).
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SourceSnapshot(Base):
    """An append-only capture of an external source's content at a moment in time."""

    __tablename__ = "source_snapshots"
    __table_args__ = (
        Index(
            "ix_source_snapshots_source_lookup",
            "source_name",
            "source_identifier",
            "retrieved_at",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    source_name: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    source_identifier: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    content_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    publication_status: Mapped[str | None] = mapped_column(String(64), nullable=True)
