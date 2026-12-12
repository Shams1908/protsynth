"""SequenceComparison repository: reproducible deterministic comparisons."""

from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.comparison import SequenceComparison
from app.repositories.base import BaseRepository


class SequenceComparisonRepository(BaseRepository[SequenceComparison]):
    """Data access layer for persisted sequence comparisons."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, SequenceComparison)

    def create(
        self,
        *,
        query_protein_id: str | None,
        target_protein_id: str | None,
        query_sequence_checksum: str | None,
        target_sequence_checksum: str | None,
        query_length: int,
        target_length: int,
        query_coordinate_system: str | None,
        target_coordinate_system: str | None,
        algorithm: str,
        algorithm_version: str | None,
        alignment_config: dict[str, Any],
        result_payload: dict[str, Any],
        provenance: dict[str, Any],
    ) -> SequenceComparison:
        comparison = SequenceComparison(
            query_protein_id=query_protein_id,
            target_protein_id=target_protein_id,
            query_sequence_checksum=query_sequence_checksum,
            target_sequence_checksum=target_sequence_checksum,
            query_length=query_length,
            target_length=target_length,
            query_coordinate_system=query_coordinate_system,
            target_coordinate_system=target_coordinate_system,
            algorithm=algorithm,
            algorithm_version=algorithm_version,
            alignment_config=alignment_config,
            result_payload=result_payload,
            provenance=provenance,
        )
        return self.add(comparison)

    def list_paginated(
        self,
        limit: int = 20,
        offset: int = 0,
        protein_id: str | None = None,
    ) -> tuple[list[SequenceComparison], int]:
        """Newest-first, deterministic listing, optionally scoped to one protein."""
        return self._list(limit=limit, offset=offset, protein_id=protein_id)

    def _list(
        self, *, limit: int, offset: int, protein_id: str | None
    ) -> tuple[list[SequenceComparison], int]:
        filters = []
        if protein_id is not None:
            filters.append(
                or_(
                    SequenceComparison.query_protein_id == protein_id,
                    SequenceComparison.target_protein_id == protein_id,
                )
            )

        total = self.session.scalar(
            select(func.count()).select_from(SequenceComparison).where(*filters)
        )
        stmt = (
            select(SequenceComparison)
            .where(*filters)
            .order_by(SequenceComparison.created_at.desc(), SequenceComparison.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)