"""Protein ingestion and search orchestration (P2).

Ownership: P2 — Backend foundation.

This module is the unit-of-work boundary for ingesting a single UniProt protein.
It coordinates the existing P3 retrieval→normalization pipeline
(:class:`~app.pipelines.ingestion.protein_ingestion.ProteinIngestionPipeline`),
persists the normalized protein through
:class:`~app.repositories.protein_repository.ProteinRepository`, records a
:class:`~app.models.source_snapshot.SourceSnapshot` for provenance, and owns the
database transaction (commit on success, rollback on failure).

It also provides read-only federated *search* orchestration
(:class:`ProteinSearchService`), which never persists.

It performs no HTTP, no FASTA parsing, no sequence normalization and no
checksumming — those remain P3 responsibilities.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import ProtSynthError
from app.models.protein import Protein
from app.models.source_snapshot import SourceSnapshot
from app.pipelines.ingestion.protein_ingestion import ProteinIngestionPipeline
from app.pipelines.normalization.protein_normalizer import NormalizedProteinRecord
from app.repositories.protein_repository import ProteinRepository, scientific_content
from app.repositories.source_snapshot_repository import SourceSnapshotRepository

__all__ = [
    "IngestionError",
    "IngestionPersistenceError",
    "IngestionResult",
    "InvalidAccessionError",
    "ProteinIngestionService",
    "ProteinNormalizationError",
    "ProteinNotFoundError",
    "ProteinSearchOutcome",
    "ProteinSearchService",
    "SourceProvenance",
    "extract_provenance",
    "source_content_hash",
]

logger = logging.getLogger(__name__)

#: UniProt-style accessions: an alphanumeric lead followed by word/dot/dash
#: characters (fixtures use ``SYNTH_P00001``; real accessions look like ``P01308``).
_ACCESSION_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")
_MAX_ACCESSION_LENGTH = 64  # matches proteins.accession String(64)


# ---------------------------------------------------------------------------
# Application-level error types
# ---------------------------------------------------------------------------
class IngestionError(ProtSynthError):
    """Base class for protein ingestion orchestration failures."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(code=code, message=message, status_code=status_code, details=details)


class InvalidAccessionError(IngestionError):
    """Raised when the supplied accession is empty or malformed."""

    def __init__(self, accession: str | None) -> None:
        super().__init__(
            code="INVALID_ACCESSION",
            message="The protein accession is empty or malformed.",
            status_code=422,
            details={"accession": accession or ""},
        )


class ProteinNotFoundError(IngestionError):
    """Raised when no external record exists for the requested accession."""

    def __init__(self, accession: str) -> None:
        super().__init__(
            code="PROTEIN_NOT_FOUND",
            message=f"No source record was found for protein accession '{accession}'.",
            status_code=404,
            details={"accession": accession},
        )


class ProteinNormalizationError(IngestionError):
    """Raised when a retrieved record cannot be normalized into a domain record."""

    def __init__(self, accession: str) -> None:
        super().__init__(
            code="PROTEIN_NORMALIZATION_ERROR",
            message=f"The source record for accession '{accession}' could not be normalized.",
            status_code=422,
            details={"accession": accession},
        )


class IngestionPersistenceError(IngestionError):
    """Raised when the protein or its snapshot cannot be persisted."""

    def __init__(self, accession: str) -> None:
        super().__init__(
            code="INGESTION_PERSISTENCE_ERROR",
            message=f"Failed to persist the ingested protein '{accession}'.",
            status_code=500,
            details={"accession": accession},
        )


# ---------------------------------------------------------------------------
# Provenance extraction
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class SourceProvenance:
    """Retrieval provenance extracted from a normalized record."""

    source_name: str
    source_identifier: str
    source_url: str | None
    retrieved_at: datetime


def _clean_str(value: object) -> str | None:
    if isinstance(value, str) and value.strip():
        return value.strip()
    return None


def _coerce_datetime(value: object) -> datetime | None:
    """Parse a provenance timestamp, preserving timezone awareness."""
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.strip())
        except ValueError:
            return None
    else:
        return None

    if parsed.tzinfo is None:
        # The source supplied a naive timestamp. Interpret it as UTC (the
        # project default) rather than dropping it; a timezone is never
        # fabricated.
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


def extract_provenance(record: NormalizedProteinRecord) -> SourceProvenance:
    """Extract retrieval provenance from ``record.annotations["provenance"]``.

    Source name/identifier fall back to the record's own ``source``/``accession``
    when the source payload omits them. When the source supplies no retrieval
    timestamp, the moment of this ingestion is used — no source field is
    invented.
    """
    annotations = record.annotations if isinstance(record.annotations, dict) else {}
    raw = annotations.get("provenance")
    raw = raw if isinstance(raw, dict) else {}

    source_name = _clean_str(raw.get("source_name")) or record.source or "unknown"
    source_identifier = _clean_str(raw.get("source_identifier")) or record.accession
    source_url = _clean_str(raw.get("source_url"))
    retrieved_at = _coerce_datetime(raw.get("retrieved_at")) or datetime.now(UTC)

    return SourceProvenance(
        source_name=source_name,
        source_identifier=source_identifier,
        source_url=source_url,
        retrieved_at=retrieved_at,
    )


def source_content_hash(record: NormalizedProteinRecord) -> str:
    """Return a deterministic hash of the stable scientific content of a record.

    Volatile retrieval provenance is excluded, so two retrievals of identical
    source content share a hash and repeated identical ingestions can be
    recognised without creating redundant snapshots.
    """
    canonical = json.dumps(
        scientific_content(record),
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class IngestionResult:
    """Application-level outcome of a single successful ingestion."""

    accession: str
    protein_id: str
    created: bool
    updated: bool
    snapshot_id: str
    snapshot_created: bool
    content_hash: str
    retrieved_at: datetime


class ProteinIngestionService:
    """Coordinates retrieval, normalization, persistence and provenance.

    The service owns the transaction for one ingestion: it commits once when
    every intended record has been staged and rolls back on any failure, so a
    partially persisted protein or an orphaned snapshot can never survive.
    """

    def __init__(self, session: Session, pipeline: ProteinIngestionPipeline) -> None:
        self._session = session
        self._pipeline = pipeline

    async def ingest_accession(self, accession: str) -> IngestionResult:
        """Retrieve, normalize, persist and snapshot one accession atomically."""
        normalized_accession = self._validate_accession(accession)

        record = await self._fetch_record(normalized_accession)
        if record is None:
            raise ProteinNotFoundError(normalized_accession)

        provenance = extract_provenance(record)
        content_hash = source_content_hash(record)

        last_error: SQLAlchemyError | None = None
        for attempt in range(2):
            try:
                result = self._persist(record, provenance, content_hash)
                self._session.commit()
                logger.info(
                    "Ingested accession=%s created=%s updated=%s snapshot_created=%s",
                    normalized_accession,
                    result.created,
                    result.updated,
                    result.snapshot_created,
                )
                return result
            except IntegrityError as exc:
                # Concurrent ingestion of the same accession (unique constraint).
                self._session.rollback()
                last_error = exc
                if attempt == 0:
                    logger.warning(
                        "Duplicate accession '%s' detected; retrying upsert",
                        normalized_accession,
                    )
                    continue
                logger.error(
                    "Duplicate-key race persisted for accession=%s", normalized_accession
                )
                raise IngestionPersistenceError(normalized_accession) from exc
            except SQLAlchemyError as exc:
                self._session.rollback()
                logger.error(
                    "Database error persisting accession=%s: %s",
                    normalized_accession,
                    type(exc).__name__,
                )
                raise IngestionPersistenceError(normalized_accession) from exc
            except Exception:
                # Any other failure (e.g. an injected snapshot/protein error) must
                # still roll back the whole unit of work before propagating.
                self._session.rollback()
                raise

        raise IngestionPersistenceError(normalized_accession) from last_error

    # ------------------------------------------------------------------
    # Internal steps
    # ------------------------------------------------------------------
    @staticmethod
    def _validate_accession(accession: str) -> str:
        candidate = accession.strip() if isinstance(accession, str) else ""
        if (
            not candidate
            or len(candidate) > _MAX_ACCESSION_LENGTH
            or _ACCESSION_PATTERN.match(candidate) is None
        ):
            raise InvalidAccessionError(accession)
        return candidate

    async def _fetch_record(self, accession: str) -> NormalizedProteinRecord | None:
        try:
            return await self._pipeline.ingest_accession(accession)
        except ValueError as exc:
            # The normalizer rejects invalid residues/sequence formatting.
            logger.warning("Normalization failed for accession=%s", accession)
            raise ProteinNormalizationError(accession) from exc

    def _persist(
        self,
        record: NormalizedProteinRecord,
        provenance: SourceProvenance,
        content_hash: str,
    ) -> IngestionResult:
        proteins = ProteinRepository(self._session)
        snapshots = SourceSnapshotRepository(self._session)

        outcome = proteins.upsert(record, retrieved_at=provenance.retrieved_at)
        snapshot, snapshot_created = self._ensure_snapshot(
            snapshots, record, provenance, content_hash
        )

        return IngestionResult(
            accession=record.accession,
            protein_id=outcome.protein.id,
            created=outcome.created,
            updated=outcome.updated,
            snapshot_id=snapshot.id,
            snapshot_created=snapshot_created,
            content_hash=content_hash,
            retrieved_at=provenance.retrieved_at,
        )

    @staticmethod
    def _ensure_snapshot(
        snapshots: SourceSnapshotRepository,
        record: NormalizedProteinRecord,
        provenance: SourceProvenance,
        content_hash: str,
    ) -> tuple[SourceSnapshot, bool]:
        """Persist a snapshot only when the source content actually changed.

        Snapshots are append-only. A repeated retrieval whose stable content
        hash matches the latest snapshot reuses that snapshot; changed content
        appends a new immutable snapshot so corrections/retractions stay
        comparable. Association to the protein is by
        ``(source_name, source_identifier == accession)``.
        """
        latest = snapshots.get_latest_for_source(
            provenance.source_name, provenance.source_identifier
        )
        if latest is not None and latest.content_hash == content_hash:
            return latest, False

        snapshot = snapshots.create(
            source_name=provenance.source_name,
            source_identifier=provenance.source_identifier,
            source_url=provenance.source_url,
            retrieved_at=provenance.retrieved_at,
            content_hash=content_hash,
            payload=record.model_dump(),
        )
        return snapshot, True


@dataclass(frozen=True)
class ProteinSearchOutcome:
    """Read-only local search result plus any non-persisted external candidates."""

    proteins: list[Protein]
    total: int
    candidates: list[NormalizedProteinRecord]


class ProteinSearchService:
    """Federated, read-only protein search.

    Search is deliberately distinct from ingestion: it **never persists**.
    Persisted proteins are matched from the local repository; when (and only
    when) the local store yields no match, the existing P3 pipeline is consulted
    for external candidates. Candidates carry no internal identity and are
    returned separately, so external matches are never fabricated into database
    records.
    """

    def __init__(
        self,
        repository: ProteinRepository,
        pipeline: ProteinIngestionPipeline,
    ) -> None:
        self._repository = repository
        self._pipeline = pipeline

    async def search(
        self,
        *,
        query: str,
        organism: str | None,
        limit: int,
        offset: int,
    ) -> ProteinSearchOutcome:
        proteins, total = self._repository.search_local_paginated(
            query, organism=organism, limit=limit, offset=offset
        )

        candidates: list[NormalizedProteinRecord] = []
        if total == 0:
            # Local-first: only consult the external index when nothing is
            # persisted, so known proteins never depend on external availability.
            candidates = await self._pipeline.ingest_search(
                query, organism=organism, limit=limit
            )

        return ProteinSearchOutcome(proteins=proteins, total=total, candidates=candidates)
