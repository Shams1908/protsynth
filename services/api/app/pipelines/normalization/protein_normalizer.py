"""Typed contract for normalizing external protein payloads into ProtSynth domain records.

Ownership: P3 — Scientific Integrations & Sequence Processing (P3 Phase 1).

The ``NormalizedProteinRecord`` / ``ProteinNormalizerProtocol`` contracts are
reused unchanged by P2 (``app.schemas.scientific_contracts`` re-exports them).
This module adds a concrete :class:`ProteinNormalizer` implementation and one
additive, backward-compatible optional field (``sequence_checksum``) so P2 can
populate the ``proteins.sequence_checksum`` column.
"""

from typing import Any, Protocol

from pydantic import BaseModel, Field

from app.integrations.uniprot.schemas import UniProtEntryPayload
from app.utils.sequence import normalize_protein_sequence, sequence_checksum

__all__ = [
    "NormalizedProteinRecord",
    "ProteinNormalizer",
    "ProteinNormalizerProtocol",
]


class NormalizedProteinRecord(BaseModel):
    """Canonical, validated protein payload ready for ProteinRepository persistence."""

    accession: str
    name: str
    organism: str | None = None
    sequence: str | None = None
    sequence_length: int | None = None
    gene_names: list[str] = Field(default_factory=list)
    annotations: dict[str, Any] = Field(default_factory=dict)
    source: str = "uniprot"
    #: Additive (P3 Phase 1): SHA-256 of the normalized sequence. Optional so
    #: existing callers constructing the record without a checksum still work.
    sequence_checksum: str | None = None


class ProteinNormalizerProtocol(Protocol):
    """Contract for mapping raw UniProt payloads to NormalizedProteinRecord."""

    def normalize_uniprot_entry(self, entry: UniProtEntryPayload) -> NormalizedProteinRecord:
        """Validate sequence via BioPython and normalize metadata without fabricating fields."""
        ...


class ProteinNormalizer:
    """Deterministic implementation of :class:`ProteinNormalizerProtocol`.

    - Normalizes and validates the sequence via
      :func:`app.utils.sequence.normalize_protein_sequence`.
    - Invalid residues raise ``ValueError``; they are never silently fixed.
    - Computes length and a deterministic SHA-256 checksum.
    - Preserves source metadata (including any UniProt retrieval provenance)
      untouched on ``annotations``.
    """

    def normalize_uniprot_entry(self, entry: UniProtEntryPayload) -> NormalizedProteinRecord:
        sequence: str | None = None
        sequence_length: int | None = None
        checksum: str | None = None

        if entry.sequence is not None:
            normalized = normalize_protein_sequence(entry.sequence)
            if normalized:
                sequence = normalized
                sequence_length = len(normalized)
                checksum = sequence_checksum(normalized)

        return NormalizedProteinRecord(
            accession=entry.primary_accession,
            name=entry.protein_name,
            organism=entry.organism_name,
            sequence=sequence,
            sequence_length=sequence_length,
            gene_names=list(entry.gene_names),
            annotations=dict(entry.raw_annotations),
            source=entry.source,
            sequence_checksum=checksum,
        )
