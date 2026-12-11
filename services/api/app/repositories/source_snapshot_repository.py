"""SourceSnapshot repository: append-only captures of external sources."""

from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.source_snapshot import SourceSnapshot
from app.repositories.base import BaseRepository


class SourceSnapshotRepository(BaseRepository[SourceSnapshot]):
    """Data access layer for append-only source snapshots."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, SourceSnapshot)

    def create(
        self,
        *,
        source_name: str,
        source_identifier: str,
        retrieved_at: datetime,
        source_url: str | None = None,
        content_hash: str | None = None,
        payload: dict[str, Any] | None = None,
        publication_status: str | None = None,
    ) -> SourceSnapshot:
        snapshot = SourceSnapshot(
            source_name=source_name,
            source_identifier=source_identifier,
            source_url=source_url,
            retrieved_at=retrieved_at,
            content_hash=content_hash,
            payload=payload,
            publication_status=publication_status,
        )
        return self.add(snapshot)

    def get_latest_for_source(
        self, source_name: str, source_identifier: str
    ) -> SourceSnapshot | None:
        """Return the most recently retrieved snapshot for a source (newest first)."""
        stmt = (
            select(SourceSnapshot)
            .where(
                SourceSnapshot.source_name == source_name,
                SourceSnapshot.source_identifier == source_identifier,
            )
            .order_by(SourceSnapshot.retrieved_at.desc(), SourceSnapshot.id.desc())
        )
        return self.session.scalar(stmt)
