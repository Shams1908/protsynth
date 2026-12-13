"""Publication, ProteinPublication, and immutable Full-Text repositories (LIT-1 & LIT-2)."""

from datetime import date, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.protein_publication import ProteinPublication
from app.models.publication import Publication
from app.models.publication_full_text import (
    FullTextRetrievalAttempt,
    PublicationFullTextVersion,
    PublicationParagraph,
    PublicationSection,
)
from app.modules.literature.jats_parser import ParsedJatsDocument
from app.repositories.base import BaseRepository


class PublicationRepository(BaseRepository[Publication]):
    """Data access layer for Publications, associations, full-text versions, and attempts."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Publication)

    def get_by_external_id(self, external_id: str) -> Publication | None:
        stmt = select(Publication).where(Publication.external_id == external_id)
        return self.session.scalar(stmt)

    def _backfill_null_metadata(
        self,
        pub: Publication,
        *,
        pmcid: str | None,
        is_open_access: bool | None,
        in_epmc: bool | None,
        keywords: list[str] | None,
    ) -> None:
        """Backfill null/empty LIT-2 metadata without overwriting non-empty existing values."""
        if pub.pmcid is None and pmcid is not None:
            pub.pmcid = pmcid
        if pub.is_open_access is None and is_open_access is not None:
            pub.is_open_access = is_open_access
        if pub.in_epmc is None and in_epmc is not None:
            pub.in_epmc = in_epmc
        if (not pub.keywords) and keywords:
            pub.keywords = list(keywords)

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
        pmcid: str | None = None,
        is_open_access: bool | None = None,
        in_epmc: bool | None = None,
        keywords: list[str] | None = None,
    ) -> tuple[Publication, bool]:
        """Return ``(publication, created)`` deduplicating strictly by ``external_id``.

        On rediscovery, backfills null/empty LIT-2 metadata without overwriting existing values.
        """
        existing = self.get_by_external_id(external_id)
        if existing is not None:
            self._backfill_null_metadata(
                existing,
                pmcid=pmcid,
                is_open_access=is_open_access,
                in_epmc=in_epmc,
                keywords=keywords,
            )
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
            pmcid=pmcid,
            is_open_access=is_open_access,
            in_epmc=in_epmc,
            keywords=list(keywords) if keywords else [],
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
            self._backfill_null_metadata(
                winner,
                pmcid=pmcid,
                is_open_access=is_open_access,
                in_epmc=in_epmc,
                keywords=keywords,
            )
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
        """Return ``(association, created)`` preserving first-discovery provenance."""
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
        self,
        protein_id: str,
        limit: int = 20,
        offset: int = 0,
        relevance_tier: str | None = None,
    ) -> tuple[list[tuple[ProteinPublication, Publication]], int]:
        """Return paginated ``(ProteinPublication, Publication)`` pairs for a protein."""
        filters = [ProteinPublication.protein_id == protein_id]
        if relevance_tier is not None:
            filters.append(ProteinPublication.relevance_tier == relevance_tier)

        total = (
            self.session.scalar(
                select(func.count()).select_from(ProteinPublication).where(*filters)
            )
            or 0
        )
        stmt = (
            select(ProteinPublication, Publication)
            .join(Publication, ProteinPublication.publication_id == Publication.id)
            .where(*filters)
            .order_by(ProteinPublication.retrieved_at.desc(), ProteinPublication.id.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = [(row[0], row[1]) for row in self.session.execute(stmt).all()]
        return rows, int(total)

    def list_all_for_protein(
        self, protein_id: str
    ) -> list[tuple[ProteinPublication, Publication]]:
        """Return all linked ``(ProteinPublication, Publication)`` pairs for a protein."""
        stmt = (
            select(ProteinPublication, Publication)
            .join(Publication, ProteinPublication.publication_id == Publication.id)
            .where(ProteinPublication.protein_id == protein_id)
            .order_by(ProteinPublication.retrieved_at.desc(), ProteinPublication.id.desc())
        )
        return [(row[0], row[1]) for row in self.session.execute(stmt).all()]

    # ------------------------------------------------------------------
    # Full-text versions & retrieval attempts (LIT-2)
    # ------------------------------------------------------------------
    def get_latest_full_text_version(
        self, publication_id: str, *, load_tree: bool = False
    ) -> PublicationFullTextVersion | None:
        stmt = (
            select(PublicationFullTextVersion)
            .where(PublicationFullTextVersion.publication_id == publication_id)
            .order_by(PublicationFullTextVersion.version_number.desc())
            .limit(1)
        )
        if load_tree:
            stmt = stmt.options(
                selectinload(PublicationFullTextVersion.sections),
                selectinload(PublicationFullTextVersion.paragraphs),
            )
        return self.session.scalar(stmt)

    def get_full_text_version(
        self,
        publication_id: str,
        version_number: int | None = None,
        *,
        load_tree: bool = True,
    ) -> PublicationFullTextVersion | None:
        if version_number is None:
            return self.get_latest_full_text_version(publication_id, load_tree=load_tree)
        stmt = select(PublicationFullTextVersion).where(
            PublicationFullTextVersion.publication_id == publication_id,
            PublicationFullTextVersion.version_number == version_number,
        )
        if load_tree:
            stmt = stmt.options(
                selectinload(PublicationFullTextVersion.sections),
                selectinload(PublicationFullTextVersion.paragraphs),
            )
        return self.session.scalar(stmt)

    def list_full_text_versions(
        self, publication_id: str, limit: int = 20, offset: int = 0
    ) -> list[PublicationFullTextVersion]:
        stmt = (
            select(PublicationFullTextVersion)
            .where(PublicationFullTextVersion.publication_id == publication_id)
            .order_by(PublicationFullTextVersion.version_number.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all())

    def get_latest_retrieval_attempt(
        self, publication_id: str
    ) -> FullTextRetrievalAttempt | None:
        stmt = (
            select(FullTextRetrievalAttempt)
            .where(FullTextRetrievalAttempt.publication_id == publication_id)
            .order_by(
                FullTextRetrievalAttempt.attempted_at.desc(),
                FullTextRetrievalAttempt.id.desc(),
            )
            .limit(1)
        )
        return self.session.scalar(stmt)

    def list_retrieval_attempts(
        self, publication_id: str, limit: int = 20, offset: int = 0
    ) -> list[FullTextRetrievalAttempt]:
        stmt = (
            select(FullTextRetrievalAttempt)
            .where(FullTextRetrievalAttempt.publication_id == publication_id)
            .order_by(
                FullTextRetrievalAttempt.attempted_at.desc(),
                FullTextRetrievalAttempt.id.desc(),
            )
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all())

    def create_full_text_version(
        self,
        *,
        publication_id: str,
        source_snapshot_id: str,
        pmcid: str,
        source_name: str,
        content_hash: str,
        retrieved_at: datetime,
        parsed: ParsedJatsDocument,
    ) -> PublicationFullTextVersion:
        """Insert a new immutable full-text version with sections and paragraphs."""
        version: PublicationFullTextVersion | None = None
        for _ in range(3):
            max_ver = (
                self.session.scalar(
                    select(func.max(PublicationFullTextVersion.version_number)).where(
                        PublicationFullTextVersion.publication_id == publication_id
                    )
                )
                or 0
            )
            candidate = PublicationFullTextVersion(
                publication_id=publication_id,
                version_number=int(max_ver) + 1,
                source_snapshot_id=source_snapshot_id,
                pmcid=pmcid,
                source_name=source_name,
                content_hash=content_hash,
                parser_version=parsed.parser_version,
                license_url=parsed.license_url,
                license_text=parsed.license_text,
                copyright_statement=parsed.copyright_statement,
                tables=parsed.tables,
                figures=parsed.figures,
                references=parsed.references,
                retrieved_at=retrieved_at,
            )
            try:
                with self.session.begin_nested():
                    self.session.add(candidate)
                    self.session.flush()
                version = candidate
                break
            except IntegrityError:
                continue

        if version is None:
            raise RuntimeError("Failed to allocate monotonic full-text version_number.")

        # Insert sections in pre-order so parent_section_id always exists in the same version.
        section_id_by_index: dict[int, str] = {}
        for sec in parsed.sections:
            parent_id = (
                section_id_by_index[sec.parent_section_index]
                if sec.parent_section_index is not None
                else None
            )
            sec_row = PublicationSection(
                full_text_version_id=version.id,
                parent_section_id=parent_id,
                section_index=sec.section_index,
                section_path=sec.section_path,
                heading=sec.heading,
                section_type=sec.section_type,
            )
            self.session.add(sec_row)
            self.session.flush()
            section_id_by_index[sec.section_index] = sec_row.id

        for para in parsed.paragraphs:
            sec_id = section_id_by_index[para.section_index]
            para_row = PublicationParagraph(
                full_text_version_id=version.id,
                section_id=sec_id,
                section_paragraph_index=para.section_paragraph_index,
                document_paragraph_index=para.document_paragraph_index,
                paragraph_key=para.paragraph_key,
                text=para.text,
                char_start=para.char_start,
                char_end=para.char_end,
                xref_rids=para.xref_rids,
            )
            self.session.add(para_row)

        self.session.flush()
        return version

    def create_retrieval_attempt(
        self,
        *,
        publication_id: str,
        pmcid: str | None,
        source_name: str,
        outcome: str,
        is_permanent: bool,
        source_snapshot_id: str | None = None,
        full_text_version_id: str | None = None,
        error_code: str | None = None,
        error_message: str | None = None,
        attempted_at: datetime | None = None,
    ) -> FullTextRetrievalAttempt:
        attempt = FullTextRetrievalAttempt(
            publication_id=publication_id,
            pmcid=pmcid,
            source_name=source_name,
            outcome=outcome,
            is_permanent=is_permanent,
            source_snapshot_id=source_snapshot_id,
            full_text_version_id=full_text_version_id,
            error_code=error_code,
            error_message=error_message,
            **({"attempted_at": attempted_at} if attempted_at is not None else {}),
        )
        self.session.add(attempt)
        self.session.flush()
        return attempt
