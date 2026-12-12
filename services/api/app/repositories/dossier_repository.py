"""Dossier repository: dossiers and their evidence sets."""

from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.domain.enums import DossierStatus
from app.models.dossier import Dossier, DossierEvidence
from app.repositories.base import BaseRepository


class DossierRepository(BaseRepository[Dossier]):
    """Data access layer for dossiers and their (unique) evidence links."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Dossier)

    def create(
        self,
        *,
        protein_id: str,
        research_question: str,
        status: str = DossierStatus.OPEN.value,
    ) -> Dossier:
        dossier = Dossier(
            protein_id=protein_id,
            research_question=research_question,
            status=status,
        )
        return self.add(dossier)

    def get_by_protein_and_question(
        self, protein_id: str, research_question: str
    ) -> Dossier | None:
        """Find an existing dossier for the same protein and question."""
        stmt = select(Dossier).where(
            Dossier.protein_id == protein_id,
            Dossier.research_question == research_question,
        )
        return self.session.scalar(stmt)

    def add_evidence(self, dossier_id: str, evidence_id: str) -> DossierEvidence:
        """Link one evidence record into a dossier's evidence set.

        The unique (dossier_id, evidence_id) constraint rejects duplicates.
        """
        link = DossierEvidence(dossier_id=dossier_id, evidence_id=evidence_id)
        return self.add(link)

    def list_evidence(self, dossier_id: str) -> list[DossierEvidence]:
        stmt = (
            select(DossierEvidence)
            .where(DossierEvidence.dossier_id == dossier_id)
            .order_by(DossierEvidence.created_at, DossierEvidence.id)
        )
        return list(self.session.scalars(stmt).all())

    def list_paginated(
        self,
        limit: int = 20,
        offset: int = 0,
        protein_id: str | None = None,
    ) -> tuple[list[Dossier], int]:
        """Chronological, deterministic listing (created_at then id).

        An optional ``protein_id`` filter uses the existing dossier→protein
        foreign key, supporting a protein-scoped dossier view without adding a
        new relationship.
        """
        if protein_id is None:
            return super().list_paginated(
                limit=limit, offset=offset, order_by=(Dossier.created_at, Dossier.id)
            )

        filters = [Dossier.protein_id == protein_id]
        total = self.session.scalar(
            select(func.count()).select_from(Dossier).where(*filters)
        )
        stmt = (
            select(Dossier)
            .where(*filters)
            .order_by(Dossier.created_at, Dossier.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)

    def list_recent_updated(self, since: datetime, limit: int = 5) -> list[Dossier]:
        """Most-recently-updated dossiers at/after ``since`` (stable tie-break on id)."""
        stmt = (
            select(Dossier)
            .where(Dossier.updated_at >= since)
            .order_by(Dossier.updated_at.desc(), Dossier.id)
            .limit(limit)
        )
        return list(self.session.scalars(stmt).all())
