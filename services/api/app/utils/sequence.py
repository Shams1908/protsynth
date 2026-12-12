"""Deterministic BioPython sequence utilities.

Sequence parsing, validation, residue-level operations, FASTA parsing and
sequence checksums must remain deterministic and independently testable — never
delegated to an LLM.

Ownership: P3 — Scientific Integrations & Sequence Processing (P3 Phase 1).

Responsibilities are deliberately separated:

- :func:`normalize_protein_sequence` — character-level normalization/validation.
- :func:`parse_fasta` — record-level FASTA structure (headers, records), which
  delegates character validation to :func:`normalize_protein_sequence`.
- :func:`sequence_checksum` — deterministic identity of a normalized sequence.
- :func:`summarize_protein_sequence` — length / molecular-weight summary.

This module performs no network or database access.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass

from Bio.Seq import Seq
from Bio.SeqUtils import molecular_weight

# ---------------------------------------------------------------------------
# Amino-acid alphabet policy (explicit and testable)
# ---------------------------------------------------------------------------
# The 20 canonical amino acids.
STANDARD_AMINO_ACIDS: frozenset[str] = frozenset("ACDEFGHIKLMNPQRSTVWY")

# IUPAC ambiguity codes plus the two "special" encoded residues:
#   B = Asx (Asp/Asn), Z = Glx (Glu/Gln), J = Leu/Ile,
#   X = any/unknown, U = selenocysteine, O = pyrrolysine.
# These are *accepted* but are flagged as ambiguous and are never silently
# rewritten into a canonical residue.
AMBIGUOUS_AMINO_ACIDS: frozenset[str] = frozenset("BZXJUO")

# The full alphabet accepted by the normalizer and FASTA parser.
ACCEPTED_AMINO_ACIDS: frozenset[str] = STANDARD_AMINO_ACIDS | AMBIGUOUS_AMINO_ACIDS

__all__ = [
    "ACCEPTED_AMINO_ACIDS",
    "AMBIGUOUS_AMINO_ACIDS",
    "STANDARD_AMINO_ACIDS",
    "FastaRecord",
    "SequenceSummary",
    "normalize_protein_sequence",
    "parse_fasta",
    "sequence_checksum",
    "summarize_protein_sequence",
]


@dataclass(frozen=True)
class SequenceSummary:
    """Deterministic summary of a normalized protein sequence."""

    cleaned_sequence: str
    length: int
    molecular_weight_da: float | None


@dataclass(frozen=True)
class FastaRecord:
    """A single parsed FASTA record.

    ``sequence`` is the normalized, validated, upper-cased sequence.
    ``raw_sequence`` preserves the original residue text (line breaks and case
    included) for traceability. ``checksum`` is the SHA-256 digest of
    ``sequence`` (see :func:`sequence_checksum`).
    """

    header: str
    identifier: str | None
    description: str | None
    sequence: str
    raw_sequence: str
    length: int
    checksum: str


def _clean_sequence_text(raw_sequence: str) -> str:
    """Remove FASTA header lines and all whitespace, then upper-case."""
    lines = [
        line.strip()
        for line in raw_sequence.splitlines()
        if line.strip() and not line.lstrip().startswith(">")
    ]
    joined = "".join(lines)
    return "".join(joined.split()).upper()


def normalize_protein_sequence(raw_sequence: str) -> str:
    """Normalize and validate a protein sequence.

    - FASTA header lines (starting with ``>``) are removed.
    - All whitespace, including line breaks, is removed.
    - Characters are upper-cased.
    - Accepted ambiguity codes are preserved unchanged.
    - Any symbol outside :data:`ACCEPTED_AMINO_ACIDS` raises ``ValueError``;
      invalid characters are never silently replaced or dropped.
    """
    cleaned = _clean_sequence_text(raw_sequence)
    invalid = sorted(set(cleaned) - ACCEPTED_AMINO_ACIDS)
    if invalid:
        raise ValueError(
            "Invalid amino acid symbol(s): " + ", ".join(repr(symbol) for symbol in invalid)
        )
    return cleaned


def sequence_checksum(raw_sequence: str) -> str:
    """Return the deterministic SHA-256 hex digest of a normalized sequence.

    The digest is computed over the uppercase, whitespace-free, header-free
    sequence, so any formatting difference (FASTA header, line breaks, case,
    embedded whitespace) yields the same checksum for the same biological
    sequence.
    """
    normalized = normalize_protein_sequence(raw_sequence)
    return hashlib.sha256(normalized.encode("ascii")).hexdigest()


def _split_fasta_header(header: str) -> tuple[str | None, str | None]:
    """Split a header body into ``(identifier, description)``."""
    parts = header.split(maxsplit=1)
    if not parts:
        return None, None
    identifier = parts[0]
    description = parts[1] if len(parts) > 1 else None
    return identifier, description


def parse_fasta(text: str) -> list[FastaRecord]:
    """Parse FASTA text into structured, validated records.

    Behaviour:

    - A record begins at a line whose stripped form starts with ``>``.
    - Blank lines are ignored.
    - Multi-line sequences are joined; whitespace is removed during
      normalization.
    - An empty record (header with no residues) yields an empty sequence.
    - Sequence data before the first header, or an empty header line, raises
      ``ValueError`` (malformed FASTA).
    - Residues are validated via :func:`normalize_protein_sequence`; invalid
      characters raise ``ValueError``.
    - Empty or whitespace-only input yields an empty list.
    """
    records: list[FastaRecord] = []
    current_header: str | None = None
    current_sequence_lines: list[str] = []

    def flush() -> None:
        nonlocal current_header, current_sequence_lines
        if current_header is None:
            return
        raw_sequence = "\n".join(current_sequence_lines)
        normalized = normalize_protein_sequence(raw_sequence)
        identifier, description = _split_fasta_header(current_header)
        records.append(
            FastaRecord(
                header=current_header,
                identifier=identifier,
                description=description,
                sequence=normalized,
                raw_sequence=raw_sequence,
                length=len(normalized),
                checksum=sequence_checksum(normalized),
            )
        )
        current_header = None
        current_sequence_lines = []

    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith(">"):
            flush()
            header = stripped[1:].strip()
            if not header:
                raise ValueError("Malformed FASTA: empty header line.")
            current_header = header
        else:
            if current_header is None:
                raise ValueError(
                    "Malformed FASTA: sequence data encountered before the first header line."
                )
            current_sequence_lines.append(stripped)

    flush()
    return records


def summarize_protein_sequence(raw_sequence: str) -> SequenceSummary:
    """Compute deterministic sequence length and molecular weight using BioPython."""
    cleaned = normalize_protein_sequence(raw_sequence)
    if not cleaned:
        return SequenceSummary(cleaned_sequence="", length=0, molecular_weight_da=None)

    seq = Seq(cleaned)
    mw: float | None = None
    # BioPython molecular_weight raises on ambiguous residues (B, X, Z, J, U, O)
    if set(cleaned).issubset(STANDARD_AMINO_ACIDS):
        mw = round(float(molecular_weight(seq, seq_type="protein")), 2)

    return SequenceSummary(
        cleaned_sequence=cleaned,
        length=len(seq),
        molecular_weight_da=mw,
    )
