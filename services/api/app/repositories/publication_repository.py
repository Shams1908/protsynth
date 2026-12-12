"""Publication and ProteinPublication repository with race-safe persistence."""

from datetime import date, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.protein_publication import ProteinPublication
from app.models.publication import Publication
from app.repositories.base import BaseRepository


class PublicationRepository(BaseRepository[Publication]):
    """Data access layer for canonical Publications and protein-publication links."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Publication)

    def get_by_external_id(self, external_id: str) -> Publication | None:
        stmt = select(Publication).where(Publication.external_id == external_id)
        return self.session.scalar(stmt)

    def get_or_create(
        self,
        *,
        external_id: str,
        title: str,
        authors: list[str],
        journal: str | None = None,
        publication_date: date | None = None,
        doi: str | None = None,
        abstract: str | None = None,
        source_url: str | None = None,
    ) -> tuple[Publication, bool]:
        """Return ``(publication, created)`` deduplicating strictly by ``external_id``.

        Uses a savepoint so concurrent requests inserting the same ``external_id``
        safely fall back to reading the winning row without aborting the outer transaction.
        """
        existing = self.get_by_external_id(external_id)
        if existing is not None:
            return existing, False

        publication = Publication(
            external_id=external_id,
            title=title,
            authors=authors,
            journal=journal,
            publication_date=publication_date,
            doi=doi,
            abstract=abstract,
            source_url=source_url,
        )
        try:
            with self.session.begin_nested():
                self.session.add(publication)
                self.session.flush()
            return publication, True
        except IntegrityError:
            winner = self.get_by_external_id(external_id)
            if winner is None:
                raise
            return winner, False

    def get_association(
        self, protein_id: str, publication_id: str
    ) -> ProteinPublication | None:
        stmt = select(ProteinPublication).where(
            ProteinPublication.protein_id == protein_id,
            ProteinPublication.publication_id == publication_id,
        )
        return self.session.scalar(stmt)

    def link_to_protein(
        self,
        *,
        protein_id: str,
        publication_id: str,
        source_name: str,
        query_text: str,
        source_snapshot_id: str | None,
        retrieved_at: datetime,
    ) -> tuple[ProteinPublication, bool]:
        """Return ``(association, created)`` preserving first-discovery provenance.

        If ``(protein_id, publication_id)`` already exists, it is returned unchanged
        without overwriting ``query_text`` or ``source_snapshot_id``.
        """
        existing = self.get_association(protein_id, publication_id)
        if existing is not None:
            return existing, False

        association = ProteinPublication(
            protein_id=protein_id,
            publication_id=publication_id,
            source_name=source_name,
            query_text=query_text,
            source_snapshot_id=source_snapshot_id,
            retrieved_at=retrieved_at,
        )
        try:
            with self.session.begin_nested():
                self.session.add(association)
                self.session.flush()
            return association, True
        except IntegrityError:
            winner = self.get_association(protein_id, publication_id)
            if winner is None:
                raise
            return winner, False

    def list_for_protein(
        self, protein_id: str, limit: int = 20, offset: int = 0
    ) -> tuple[list[tuple[ProteinPublication, Publication]], int]:
        """Return paginated ``(ProteinPublication, Publication)`` pairs for a protein."""
        total = (
            self.session.scalar(
                select(func.count())
                .select_from(ProteinPublication)
                .where(ProteinPublication.protein_id == protein_id)
            )
            or 0
        )
        stmt = (
            select(ProteinPublication, Publication)
            .join(Publication, ProteinPublication.publication_id == Publication.id)
            .where(ProteinPublication.protein_id == protein_id)
            .order_by(ProteinPublication.retrieved_at.desc(), ProteinPublication.id.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = [(row[0], row[1]) for row in self.session.execute(stmt).all()]
        return rows, int(total)
