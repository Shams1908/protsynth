"""Deterministic literature discovery service (LIT-1).

Connects a persisted Protein target to Europe PMC candidate publications,
preserving append-only SourceSnapshot provenance and first-discovery
ProteinPublication associations without creating Evidence rows.
"""

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.integrations.europe_pmc.client import EuropePmcClient
from app.integrations.europe_pmc.schemas import EuropePmcArticle
from app.models.protein import Protein
from app.models.protein_publication import ProteinPublication
from app.models.publication import Publication
from app.repositories.protein_repository import ProteinRepository
from app.repositories.publication_repository import PublicationRepository
from app.repositories.source_snapshot_repository import SourceSnapshotRepository


def _quote_term(term: str) -> str:
    cleaned = term.replace('"', "").strip()
    if not cleaned:
        return ""
    if " " in cleaned:
        return f'"{cleaned}"'
    return cleaned


def build_europe_pmc_query(
    protein: Protein,
    *,
    additional_terms: list[str] | None = None,
    include_organism: bool = True,
) -> str:
    """Build a deterministic Europe PMC query from persisted protein metadata."""
    identity_terms: list[str] = []
    seen: set[str] = set()

    def _add(raw: str | None) -> None:
        if not raw:
            return
        quoted = _quote_term(raw)
        if quoted and quoted.lower() not in seen:
            seen.add(quoted.lower())
            identity_terms.append(quoted)

    _add(protein.accession)
    for gene in protein.gene_names or []:
        _add(gene)
    _add(protein.name)

    clauses: list[str] = []
    if identity_terms:
        clauses.append("(" + " OR ".join(identity_terms) + ")")

    if include_organism and protein.organism:
        org_term = _quote_term(protein.organism)
        if org_term:
            clauses.append(org_term)

    if additional_terms:
        extra = [_quote_term(t) for t in additional_terms if _quote_term(t)]
        if extra:
            clauses.append("(" + " OR ".join(extra) + ")")

    return " AND ".join(clauses)


@dataclass(frozen=True)
class LiteratureSearchOutcome:
    protein_id: str
    source: str
    query_text: str
    source_snapshot_id: str
    retrieved_at: datetime
    hit_count: int
    next_cursor_mark: str | None
    created_publications: int
    linked_publications: int
    publications: list[Publication]


class LiteratureService:
    """Coordinates deterministic Europe PMC literature discovery and persistence."""

    def __init__(self, session: Session, client: EuropePmcClient) -> None:
        self.session = session
        self.client = client
        self.protein_repo = ProteinRepository(session)
        self.publication_repo = PublicationRepository(session)
        self.snapshot_repo = SourceSnapshotRepository(session)

    async def search_and_persist(
        self,
        *,
        protein_id: str,
        additional_terms: list[str] | None = None,
        include_organism: bool = True,
        page_size: int = 20,
        cursor_mark: str = "*",
    ) -> LiteratureSearchOutcome:
        """Discover candidate publications for a persisted protein and store atomically."""
        protein = self.protein_repo.get_by_id(protein_id)
        if protein is None:
            raise NotFoundError("Protein", protein_id)

        query_text = build_europe_pmc_query(
            protein,
            additional_terms=additional_terms,
            include_organism=include_organism,
        )

        result = await self.client.search(
            query=query_text,
            page_size=page_size,
            cursor_mark=cursor_mark,
        )

        # Deduplicate strictly by provider-qualified external_id within this response batch.
        deduped_articles: list[EuropePmcArticle] = []
        seen_ids: set[str] = set()
        for article in result.articles:
            if article.external_id not in seen_ids:
                seen_ids.add(article.external_id)
                deduped_articles.append(article)

        canonical_json = json.dumps(result.raw_payload, sort_keys=True, separators=(",", ":"))
        content_hash = hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()

        created_publications = 0
        linked_publications = 0
        persisted_publications: list[Publication] = []

        try:
            # Always record an append-only SourceSnapshot, even when hit_count == 0.
            snapshot = self.snapshot_repo.create(
                source_name=self.client.source_name,
                source_identifier=f"protein:{protein.accession}:cursor:{cursor_mark}",
                source_url=result.request_url,
                retrieved_at=result.retrieved_at,
                content_hash=content_hash,
                payload={
                    "query_text": query_text,
                    "cursor_mark": cursor_mark,
                    "next_cursor_mark": result.next_cursor_mark,
                    "hit_count": result.hit_count,
                    "raw_response": result.raw_payload,
                },
            )

            for article in deduped_articles:
                pub, pub_created = self.publication_repo.get_or_create(
                    external_id=article.external_id,
                    title=article.title,
                    authors=article.authors,
                    journal=article.journal,
                    publication_date=article.publication_date,
                    doi=article.doi,
                    abstract=article.abstract,
                    source_url=article.source_url,
                )
                if pub_created:
                    created_publications += 1

                _, link_created = self.publication_repo.link_to_protein(
                    protein_id=protein.id,
                    publication_id=pub.id,
                    source_name=self.client.source_name,
                    query_text=query_text,
                    source_snapshot_id=snapshot.id,
                    retrieved_at=result.retrieved_at,
                )
                if link_created:
                    linked_publications += 1

                persisted_publications.append(pub)

            self.session.commit()
        except Exception:
            self.session.rollback()
            raise

        return LiteratureSearchOutcome(
            protein_id=protein.id,
            source=self.client.source_name,
            query_text=query_text,
            source_snapshot_id=snapshot.id,
            retrieved_at=result.retrieved_at,
            hit_count=result.hit_count,
            next_cursor_mark=result.next_cursor_mark,
            created_publications=created_publications,
            linked_publications=linked_publications,
            publications=persisted_publications,
        )

    def list_protein_publications(
        self, *, protein_id: str, limit: int = 20, offset: int = 0
    ) -> tuple[list[tuple[ProteinPublication, Publication]], int]:
        """List persisted candidate publications associated with a protein."""
        protein = self.protein_repo.get_by_id(protein_id)
        if protein is None:
            raise NotFoundError("Protein", protein_id)
        return self.publication_repo.list_for_protein(protein_id, limit=limit, offset=offset)

    def get_publication(self, publication_id: str) -> Publication:
        """Fetch a single persisted publication by internal ID."""
        publication = self.publication_repo.get_by_id(publication_id)
        if publication is None:
            raise NotFoundError("Publication", publication_id)
        return publication
