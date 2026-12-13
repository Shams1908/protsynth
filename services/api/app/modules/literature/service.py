"""Deterministic literature discovery, relevance assessment, and full-text service (LIT-1 & LIT-2).

Guarantees:
- Relevance assessment is strictly decoupled from literature search and uses deterministic
  heuristics with dual-hash staleness detection (protein + publication metadata).
- First-discovery provenance on ProteinPublication is never overwritten.
- Full-text versions, sections, and paragraphs are immutable once created.
- Retrieval attempts are logged separately so transient failures never overwrite available content.
- Zero Evidence rows are created in LIT-1 or LIT-2.
"""

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import ExternalIntegrationError, NotFoundError
from app.integrations.europe_pmc.client import (
    EuropePmcClient,
    OversizedFullTextError,
    is_valid_pmcid,
)
from app.integrations.europe_pmc.schemas import EuropePmcArticle
from app.models.protein import Protein
from app.models.protein_publication import ProteinPublication
from app.models.publication import Publication
from app.models.publication_full_text import (
    FullTextRetrievalAttempt,
    PublicationFullTextVersion,
)
from app.modules.literature.jats_parser import PARSER_VERSION, JatsParseError, parse_jats_xml
from app.modules.literature.relevance import (
    RELEVANCE_RULE_VERSION,
    assess_protein_publication_relevance,
    compute_protein_metadata_hash,
    compute_publication_metadata_hash,
)
from app.repositories.protein_repository import ProteinRepository
from app.repositories.publication_repository import PublicationRepository
from app.repositories.source_snapshot_repository import SourceSnapshotRepository

FULLTEXT_SOURCE_NAME = "europe_pmc_fulltext"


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


@dataclass(frozen=True)
class RelevanceAssessmentBatchOutcome:
    protein_id: str
    rule_version: str
    assessed_count: int
    skipped_count: int
    pairs: list[tuple[ProteinPublication, Publication]]


@dataclass(frozen=True)
class FullTextRetrievalOutcome:
    attempt: FullTextRetrievalAttempt | None
    version: PublicationFullTextVersion | None
    used_cached_version: bool


class LiteratureService:
    """Coordinates deterministic Europe PMC discovery, relevance, and full-text versioning."""

    def __init__(
        self,
        session: Session,
        client: EuropePmcClient,
        *,
        fulltext_max_bytes: int | None = None,
    ) -> None:
        self.session = session
        self.client = client
        self.fulltext_max_bytes = (
            fulltext_max_bytes
            if fulltext_max_bytes is not None
            else get_settings().fulltext_max_bytes
        )
        self.protein_repo = ProteinRepository(session)
        self.publication_repo = PublicationRepository(session)
        self.snapshot_repo = SourceSnapshotRepository(session)

    # ------------------------------------------------------------------
    # LIT-1: Europe PMC Discovery
    # ------------------------------------------------------------------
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
                    pmcid=article.pmcid,
                    is_open_access=article.is_open_access,
                    in_epmc=article.in_epmc,
                    keywords=article.keywords,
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
        self,
        *,
        protein_id: str,
        limit: int = 20,
        offset: int = 0,
        relevance_tier: str | None = None,
    ) -> tuple[list[tuple[ProteinPublication, Publication]], int]:
        """List persisted candidate publications associated with a protein."""
        protein = self.protein_repo.get_by_id(protein_id)
        if protein is None:
            raise NotFoundError("Protein", protein_id)
        return self.publication_repo.list_for_protein(
            protein_id, limit=limit, offset=offset, relevance_tier=relevance_tier
        )

    def get_publication(self, publication_id: str) -> Publication:
        """Fetch a single persisted publication by internal ID."""
        publication = self.publication_repo.get_by_id(publication_id)
        if publication is None:
            raise NotFoundError("Publication", publication_id)
        return publication

    # ------------------------------------------------------------------
    # LIT-2: Deterministic Heuristic Relevance Assessment
    # ------------------------------------------------------------------
    def assess_protein_publications_relevance(
        self, *, protein_id: str, force: bool = False
    ) -> RelevanceAssessmentBatchOutcome:
        """Assess or reassess relevance for all candidate publications linked to a protein."""
        protein = self.protein_repo.get_by_id(protein_id)
        if protein is None:
            raise NotFoundError("Protein", protein_id)

        pairs = self.publication_repo.list_all_for_protein(protein_id)
        current_protein_hash = compute_protein_metadata_hash(protein)
        assessed_count = 0
        skipped_count = 0
        now = datetime.now(UTC)

        try:
            for assoc, pub in pairs:
                current_pub_hash = compute_publication_metadata_hash(pub)
                is_fresh = (
                    assoc.relevance_tier != "unassessed"
                    and assoc.relevance_rule_version == RELEVANCE_RULE_VERSION
                    and assoc.protein_metadata_hash == current_protein_hash
                    and assoc.publication_metadata_hash == current_pub_hash
                )
                if is_fresh and not force:
                    skipped_count += 1
                    continue

                result = assess_protein_publication_relevance(protein, pub)
                assoc.relevance_tier = result.tier
                assoc.relevance_score = result.score
                assoc.relevance_signals = result.signals
                assoc.relevance_rule_version = result.rule_version
                assoc.protein_metadata_hash = result.protein_metadata_hash
                assoc.publication_metadata_hash = result.publication_metadata_hash
                assoc.relevance_assessed_at = now
                assessed_count += 1

            self.session.commit()
        except Exception:
            self.session.rollback()
            raise

        return RelevanceAssessmentBatchOutcome(
            protein_id=protein.id,
            rule_version=RELEVANCE_RULE_VERSION,
            assessed_count=assessed_count,
            skipped_count=skipped_count,
            pairs=pairs,
        )

    # ------------------------------------------------------------------
    # LIT-2: Immutable Full-Text Retrieval & Versioning
    # ------------------------------------------------------------------
    async def retrieve_full_text(
        self, *, publication_id: str, force: bool = False
    ) -> FullTextRetrievalOutcome:
        """Retrieve and version open-access JATS XML for a persisted publication."""
        publication = self.publication_repo.get_by_id(publication_id)
        if publication is None:
            raise NotFoundError("Publication", publication_id)

        latest_version = self.publication_repo.get_latest_full_text_version(
            publication_id, load_tree=True
        )
        if latest_version is not None and not force:
            latest_attempt = self.publication_repo.get_latest_retrieval_attempt(publication_id)
            return FullTextRetrievalOutcome(
                attempt=latest_attempt,
                version=latest_version,
                used_cached_version=True,
            )

        pmcid = (publication.pmcid or "").strip().upper() or None
        if not is_valid_pmcid(pmcid):
            attempt = self._record_standalone_attempt(
                publication_id=publication.id,
                pmcid=pmcid,
                outcome="unavailable_no_pmcid",
                is_permanent=True,
                error_code="NO_VALID_PMCID",
                error_message="Publication has no valid PMCID; full text cannot be retrieved.",
            )
            return FullTextRetrievalOutcome(
                attempt=attempt, version=latest_version, used_cached_version=False
            )

        if publication.is_open_access is False:
            attempt = self._record_standalone_attempt(
                publication_id=publication.id,
                pmcid=pmcid,
                outcome="restricted_not_oa",
                is_permanent=True,
                error_code="RESTRICTED_NOT_OA",
                error_message="Publication is marked as non-open-access in Europe PMC.",
            )
            return FullTextRetrievalOutcome(
                attempt=attempt, version=latest_version, used_cached_version=False
            )

        assert pmcid is not None
        try:
            payload = await self.client.fetch_full_text_xml(
                pmcid, max_bytes=self.fulltext_max_bytes
            )
        except OversizedFullTextError as exc:
            self._record_standalone_attempt(
                publication_id=publication.id,
                pmcid=pmcid,
                outcome="oversized_payload",
                is_permanent=True,
                error_code=exc.code,
                error_message=exc.message,
            )
            raise
        except ExternalIntegrationError as exc:
            self._record_standalone_attempt(
                publication_id=publication.id,
                pmcid=pmcid,
                outcome="fetch_failed_retryable",
                is_permanent=False,
                error_code=exc.code,
                error_message=exc.message,
            )
            raise

        if payload is None:
            attempt = self._record_standalone_attempt(
                publication_id=publication.id,
                pmcid=pmcid,
                outcome="unavailable_upstream",
                is_permanent=True,
                error_code="UPSTREAM_NOT_FOUND",
                error_message=f"Europe PMC returned HTTP 404 for {pmcid}/fullTextXML.",
            )
            return FullTextRetrievalOutcome(
                attempt=attempt, version=latest_version, used_cached_version=False
            )

        # Unchanged XML with the same parser version -> record attempt('unchanged'), no new version
        if (
            latest_version is not None
            and latest_version.content_hash == payload.content_hash
            and latest_version.parser_version == PARSER_VERSION
        ):
            try:
                snapshot = self.snapshot_repo.create(
                    source_name=FULLTEXT_SOURCE_NAME,
                    source_identifier=f"pmcid:{pmcid}",
                    source_url=payload.source_url,
                    retrieved_at=payload.retrieved_at,
                    content_hash=payload.content_hash,
                    payload={
                        "pmcid": pmcid,
                        "byte_length": payload.byte_length,
                        "raw_xml": payload.raw_xml,
                    },
                )
                attempt = self.publication_repo.create_retrieval_attempt(
                    publication_id=publication.id,
                    pmcid=pmcid,
                    source_name=FULLTEXT_SOURCE_NAME,
                    outcome="unchanged",
                    is_permanent=False,
                    source_snapshot_id=snapshot.id,
                    full_text_version_id=latest_version.id,
                    attempted_at=payload.retrieved_at,
                )
                self.session.commit()
            except Exception:
                self.session.rollback()
                raise
            return FullTextRetrievalOutcome(
                attempt=attempt, version=latest_version, used_cached_version=False
            )

        # Parse JATS XML before committing; record snapshot + parse_failed attempt if invalid.
        try:
            parsed = parse_jats_xml(payload.raw_xml.encode("utf-8"))
        except JatsParseError as exc:
            try:
                snapshot = self.snapshot_repo.create(
                    source_name=FULLTEXT_SOURCE_NAME,
                    source_identifier=f"pmcid:{pmcid}",
                    source_url=payload.source_url,
                    retrieved_at=payload.retrieved_at,
                    content_hash=payload.content_hash,
                    payload={
                        "pmcid": pmcid,
                        "byte_length": payload.byte_length,
                        "raw_xml": payload.raw_xml,
                    },
                )
                self.publication_repo.create_retrieval_attempt(
                    publication_id=publication.id,
                    pmcid=pmcid,
                    source_name=FULLTEXT_SOURCE_NAME,
                    outcome="parse_failed",
                    is_permanent=True,
                    source_snapshot_id=snapshot.id,
                    error_code="JATS_PARSE_ERROR",
                    error_message=str(exc),
                    attempted_at=payload.retrieved_at,
                )
                self.session.commit()
            except Exception:
                self.session.rollback()
                raise
            raise ExternalIntegrationError(FULLTEXT_SOURCE_NAME, str(exc)) from exc

        # Atomic persistence of snapshot + immutable version + sections + paragraphs + attempt.
        try:
            snapshot = self.snapshot_repo.create(
                source_name=FULLTEXT_SOURCE_NAME,
                source_identifier=f"pmcid:{pmcid}",
                source_url=payload.source_url,
                retrieved_at=payload.retrieved_at,
                content_hash=payload.content_hash,
                payload={
                    "pmcid": pmcid,
                    "byte_length": payload.byte_length,
                    "raw_xml": payload.raw_xml,
                },
            )
            version = self.publication_repo.create_full_text_version(
                publication_id=publication.id,
                source_snapshot_id=snapshot.id,
                pmcid=pmcid,
                source_name=FULLTEXT_SOURCE_NAME,
                content_hash=payload.content_hash,
                retrieved_at=payload.retrieved_at,
                parsed=parsed,
            )
            attempt = self.publication_repo.create_retrieval_attempt(
                publication_id=publication.id,
                pmcid=pmcid,
                source_name=FULLTEXT_SOURCE_NAME,
                outcome="succeeded",
                is_permanent=False,
                source_snapshot_id=snapshot.id,
                full_text_version_id=version.id,
                attempted_at=payload.retrieved_at,
            )
            self.session.commit()
        except Exception:
            self.session.rollback()
            raise

        loaded_version = self.publication_repo.get_full_text_version(
            publication.id, version.version_number, load_tree=True
        )
        return FullTextRetrievalOutcome(
            attempt=attempt, version=loaded_version, used_cached_version=False
        )

    def get_full_text_version(
        self, *, publication_id: str, version_number: int | None = None
    ) -> PublicationFullTextVersion:
        publication = self.publication_repo.get_by_id(publication_id)
        if publication is None:
            raise NotFoundError("Publication", publication_id)
        version = self.publication_repo.get_full_text_version(
            publication_id, version_number=version_number, load_tree=True
        )
        if version is None:
            raise NotFoundError(
                "PublicationFullTextVersion",
                f"{publication_id}:v{version_number}" if version_number else publication_id,
            )
        return version

    def get_full_text_history(
        self, *, publication_id: str, limit: int = 20, offset: int = 0
    ) -> tuple[list[PublicationFullTextVersion], list[FullTextRetrievalAttempt]]:
        publication = self.publication_repo.get_by_id(publication_id)
        if publication is None:
            raise NotFoundError("Publication", publication_id)
        versions = self.publication_repo.list_full_text_versions(
            publication_id, limit=limit, offset=offset
        )
        attempts = self.publication_repo.list_retrieval_attempts(
            publication_id, limit=limit, offset=offset
        )
        return versions, attempts

    def _record_standalone_attempt(
        self,
        *,
        publication_id: str,
        pmcid: str | None,
        outcome: str,
        is_permanent: bool,
        error_code: str | None = None,
        error_message: str | None = None,
    ) -> FullTextRetrievalAttempt:
        try:
            attempt = self.publication_repo.create_retrieval_attempt(
                publication_id=publication_id,
                pmcid=pmcid,
                source_name=FULLTEXT_SOURCE_NAME,
                outcome=outcome,
                is_permanent=is_permanent,
                error_code=error_code,
                error_message=error_message,
            )
            self.session.commit()
            return attempt
        except Exception:
            self.session.rollback()
            raise
