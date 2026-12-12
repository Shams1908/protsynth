"""Protein repository."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.protein import Protein
from app.pipelines.normalization.protein_normalizer import NormalizedProteinRecord
from app.repositories.base import BaseRepository

__all__ = ["ProteinRepository", "ProteinUpsertOutcome", "scientific_content"]

#: Annotation keys that carry volatile retrieval metadata rather than
#: scientific content. They change on every fetch (the retrieval timestamp), so
#: they are excluded from change detection and snapshot content hashing.
_VOLATILE_ANNOTATION_KEYS = frozenset({"provenance"})


def _stable_annotations(annotations: dict[str, Any] | None) -> dict[str, Any]:
    """Return annotations with volatile retrieval metadata removed."""
    if not isinstance(annotations, dict):
        return {}
    return {
        key: value for key, value in annotations.items() if key not in _VOLATILE_ANNOTATION_KEYS
    }


def scientific_content(record: NormalizedProteinRecord) -> dict[str, Any]:
    """Return the stable, comparable scientific content of a normalized record.

    Retrieval provenance (``annotations["provenance"]``) is deliberately
    excluded because it is volatile. Everything else is included so that a
    genuine scientific change — sequence, checksum, name, organism, gene names,
    source, or any other annotation — is detected and can be distinguished from
    a repeated retrieval of identical content.
    """
    return {
        "accession": record.accession,
        "name": record.name,
        "organism": record.organism,
        "sequence": record.sequence,
        "sequence_length": record.sequence_length,
        "sequence_checksum": record.sequence_checksum,
        "gene_names": list(record.gene_names),
        "source": record.source,
        "annotations": _stable_annotations(record.annotations),
    }


@dataclass(frozen=True)
class ProteinUpsertOutcome:
    """Outcome of a protein upsert: the persisted row plus what changed."""

    protein: Protein
    created: bool
    updated: bool


class ProteinRepository(BaseRepository[Protein]):
    """Data access layer for Protein records."""

    def __init__(self, session: Session) -> None:
        super().__init__(session, Protein)

    def get_by_accession(self, accession: str) -> Protein | None:
        stmt = select(Protein).where(Protein.accession == accession)
        return self.session.scalar(stmt)

    def list_paginated(self, limit: int = 20, offset: int = 0) -> tuple[list[Protein], int]:
        """Chronological, deterministic listing (created_at then id)."""
        return super().list_paginated(
            limit=limit, offset=offset, order_by=(Protein.created_at, Protein.id)
        )

    def list_recent_created(
        self, since: datetime, limit: int = 5
    ) -> list[Protein]:
        """Newest-first proteins created at/after ``since`` (stable tie-break on id)."""
        stmt = (
            select(Protein)
            .where(Protein.created_at >= since)
            .order_by(Protein.created_at.desc(), Protein.id)
            .limit(limit)
        )
        return list(self.session.scalars(stmt).all())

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

    def search_local_paginated(
        self, query: str, organism: str | None = None, limit: int = 20, offset: int = 0
    ) -> tuple[list[Protein], int]:
        """Search persisted proteins with a total count for pagination.

        Deterministic ordering by ``created_at`` then ``id`` (no duplicate rows).
        """
        filters = [or_(Protein.accession.ilike(f"%{query}%"), Protein.name.ilike(f"%{query}%"))]
        if organism:
            filters.append(Protein.organism.ilike(f"%{organism}%"))

        total = self.session.scalar(
            select(func.count()).select_from(Protein).where(*filters)
        )
        stmt = (
            select(Protein)
            .where(*filters)
            .order_by(Protein.created_at, Protein.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self.session.scalars(stmt).all()), int(total or 0)

    def upsert(
        self,
        record: NormalizedProteinRecord,
        *,
        retrieved_at: datetime | None = None,
    ) -> ProteinUpsertOutcome:
        """Insert or update a protein keyed by its unique accession (no commit).

        The caller owns the transaction: this method only stages changes and
        flushes, so Python-side defaults and the unique-accession constraint are
        applied without ending the transaction. A concurrent insert of the same
        accession surfaces as ``IntegrityError`` during ``flush`` and is handled
        by the caller (see :class:`~app.modules.proteins.service.ProteinIngestionService`).
        """
        existing = self.get_by_accession(record.accession)
        if existing is None:
            protein = Protein(
                accession=record.accession,
                name=record.name,
                organism=record.organism,
                sequence=record.sequence,
                sequence_length=record.sequence_length,
                gene_names=list(record.gene_names),
                annotations=dict(record.annotations),
                source=record.source,
                sequence_checksum=record.sequence_checksum,
                retrieved_at=retrieved_at,
            )
            self.session.add(protein)
            self.session.flush()
            return ProteinUpsertOutcome(protein=protein, created=True, updated=False)

        changed = self._apply_update(existing, record, retrieved_at)
        if changed:
            self.session.flush()
        return ProteinUpsertOutcome(protein=existing, created=False, updated=changed)

    @staticmethod
    def _apply_update(
        protein: Protein,
        record: NormalizedProteinRecord,
        retrieved_at: datetime | None,
    ) -> bool:
        """Apply a non-destructive update; return whether anything changed.

        Policy: missing incoming data (``None`` / empty string / empty list)
        never erases existing non-empty data, so a partial source payload cannot
        destroy valuable stored fields. A changed sequence always replaces the
        sequence together with its derived length and checksum. ``retrieved_at``
        is refreshed only when the stored scientific content actually changes.
        """
        changed = False

        if record.name and protein.name != record.name:
            protein.name = record.name
            changed = True

        if record.organism and protein.organism != record.organism:
            protein.organism = record.organism
            changed = True

        if record.sequence is not None and (
            protein.sequence != record.sequence
            or protein.sequence_length != record.sequence_length
            or protein.sequence_checksum != record.sequence_checksum
        ):
            protein.sequence = record.sequence
            protein.sequence_length = record.sequence_length
            protein.sequence_checksum = record.sequence_checksum
            changed = True

        if record.gene_names and list(protein.gene_names or []) != list(record.gene_names):
            protein.gene_names = list(record.gene_names)
            changed = True

        incoming_annotations = dict(record.annotations)
        if incoming_annotations and _stable_annotations(protein.annotations) != _stable_annotations(
            incoming_annotations
        ):
            protein.annotations = incoming_annotations
            changed = True

        if record.source and protein.source != record.source:
            protein.source = record.source
            changed = True

        if changed and retrieved_at is not None:
            protein.retrieved_at = retrieved_at

        return changed
