"""Structure repository (P2).

Read-only listing over the persisted ``structures`` table. Ordering is
deterministic by primary key because the table has no timestamp column.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.structure import Structure
from app.repositories.base import BaseRepository

__all__ = ["StructureRepository"]


class StructureRepository(BaseRepository[Structure]):
    """Data access layer for Structure records."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Structure)

    def list_paginated(
        self,
        limit: int = 20,
        offset: int = 0,
        protein_id: str | None = None,
    ) -> tuple[list[Structure], int]:
        """List structures, optionally scoped to one persisted protein.

        The optional ``protein_id`` filter uses the existing many-to-one
        relationship (``structures.protein_id``); no new relationship is added.
        """
        if protein_id is None:
            return super().list_paginated(
                limit=limit, offset=offset, order_by=(Structure.id,)
            )

        filters = [Structure.protein_id == protein_id]
        total = self.session.scalar(
            select(func.count()).select_from(Structure).where(*filters)
        )
        stmt = (
            select(Structure)
            .where(*filters)
            .order_by(Structure.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)