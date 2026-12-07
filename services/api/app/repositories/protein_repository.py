"""Protein repository."""

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.protein import Protein
from app.repositories.base import BaseRepository


class ProteinRepository(BaseRepository[Protein]):
    """Data access layer for Protein records."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Protein)

    def get_by_accession(self, accession: str) -> Protein | None:
        stmt = select(Protein).where(Protein.accession == accession)
        return self.session.scalar(stmt)

    def search_local(
        self, query: str, organism: str | None = None, limit: int = 20, offset: int = 0
    ) -> list[Protein]:
        pattern = f"%{query}%"
        stmt = select(Protein).where(
            or_(Protein.accession.ilike(pattern), Protein.name.ilike(pattern))
        )
        if organism:
            stmt = stmt.where(Protein.organism.ilike(f"%{organism}%"))
        return list(self.session.scalars(stmt.limit(limit).offset(offset)).all())
