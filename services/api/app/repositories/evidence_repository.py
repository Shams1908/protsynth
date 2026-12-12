"""Evidence repository (P2).

Evidence is a polymorphic claim-level record associated to an entity through its
existing ``(entity_type, entity_id)`` columns (indexed by ``ix_evidence_entity``).
This repository reads that relationship; it never invents one.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.evidence import Evidence
from app.repositories.base import BaseRepository

__all__ = ["EvidenceRepository"]


class EvidenceRepository(BaseRepository[Evidence]):
    """Data access layer for Evidence records."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Evidence)

    def list_by_entity(
        self,
        entity_type: str,
        entity_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Evidence], int]:
        """Return evidence genuinely associated with ``(entity_type, entity_id)``.

        Ordering is deterministic by primary key (evidence has no timestamp
        column). Only rows matching both discriminator columns are returned.
        """
        filters = [
            Evidence.entity_type == entity_type,
            Evidence.entity_id == entity_id,
        ]
        total = self.session.scalar(
            select(func.count()).select_from(Evidence).where(*filters)
        )
        stmt = (
            select(Evidence)
            .where(*filters)
            .order_by(Evidence.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)