"""Deterministic BioPython pairwise sequence comparison (P3 Phase 1).

This module implements :class:`SequenceComparisonProtocol` declared in
``app.schemas.scientific_contracts``. It reuses the P2 contracts
(``SequenceComparisonRequest`` / ``SequenceComparisonResult`` /
``SequenceDifference``) and never re-declares them.

Alignment configuration (deterministic, documented)
---------------------------------------------------
- Algorithm: BioPython :class:`Bio.Align.PairwiseAligner`.
- Mode: ``global`` (Needleman-Wunsch; the full sequences are aligned).
- ``match_score = 2.0``
- ``mismatch_score = -1.0``
- ``open_gap_score = -10.0``
- ``extend_gap_score = -0.5``

Ambiguous residues (``BZXJUO``) are treated as ordinary symbols: equal symbols
match, different symbols mismatch. They are never silently resolved.

Coordinate conventions
----------------------
- Reported residue positions are **1-based and inclusive** within each
  sequence.
- Query and target positions are reported in independent coordinate frames.
- A position is only emitted when the corresponding coordinate system is
  supplied on the request (the ``SequenceDifference`` contract rejects a
  position without its coordinate system). When a frame is unknown, the
  residues are still reported but the position is left ``null`` — a position
  is never guessed.
- No PDB/structure numbering and no construct-relative mapping is performed
  here; sequence-level coordinates only.
"""

from __future__ import annotations

from dataclasses import dataclass

from Bio.Align import PairwiseAligner

from app.schemas.scientific_contracts import (
    SequenceComparisonRequest,
    SequenceComparisonResult,
    SequenceDifference,
    SequenceDifferenceType,
)
from app.utils.sequence import normalize_protein_sequence

__all__ = [
    "DEFAULT_ALIGNMENT_CONFIG",
    "AlignmentConfig",
    "SequenceComparer",
]


@dataclass(frozen=True)
class AlignmentConfig:
    """Explicit, deterministic scoring configuration for the pairwise aligner."""

    mode: str = "global"
    match_score: float = 2.0
    mismatch_score: float = -1.0
    open_gap_score: float = -10.0
    extend_gap_score: float = -0.5


DEFAULT_ALIGNMENT_CONFIG = AlignmentConfig()


class SequenceComparer:
    """Deterministic BioPython implementation of ``SequenceComparisonProtocol``."""

    def __init__(self, config: AlignmentConfig | None = None) -> None:
        self.config = config or DEFAULT_ALIGNMENT_CONFIG
        self._aligner = self._build_aligner(self.config)

    @staticmethod
    def _build_aligner(config: AlignmentConfig) -> PairwiseAligner:
        aligner = PairwiseAligner()
        aligner.mode = config.mode
        aligner.match_score = config.match_score
        aligner.mismatch_score = config.mismatch_score
        aligner.open_gap_score = config.open_gap_score
        aligner.extend_gap_score = config.extend_gap_score
        return aligner

    def compare_sequences(
        self, request: SequenceComparisonRequest
    ) -> SequenceComparisonResult:
        """Align ``request.query_sequence`` against ``request.target_sequence``.

        Invalid residues raise ``ValueError`` (via the normalizer); sequences
        are never modified to make them alignable.
        """
        query = normalize_protein_sequence(request.query_sequence)
        target = normalize_protein_sequence(request.target_sequence)

        query_coordinate_system = request.query_coordinate_system
        target_coordinate_system = request.target_coordinate_system

        query_blocks: list[dict[str, int]] = []

        if not query and not target:
            return SequenceComparisonResult(
                query_length=0,
                target_length=0,
                aligned_length=0,
                identity=0.0,
                coverage=0.0,
                query_coordinate_system=query_coordinate_system,
                target_coordinate_system=target_coordinate_system,
                differences=[],
                alignment_blocks=[],
                aligned_query="",
                aligned_target="",
            )

        if not query or not target:
            # The aligner rejects zero-length sequences; represent the single
            # full-length indel directly.
            query_gapped = query if query else "-" * len(target)
            target_gapped = target if target else "-" * len(query)
        else:
            alignment = self._aligner.align(query, target)[0]
            query_gapped = str(alignment[0])
            target_gapped = str(alignment[1])
            query_blocks = self._alignment_blocks(alignment)

        differences, matched_pairs, aligned_pairs = self._walk_alignment(
            query_gapped,
            target_gapped,
            query_coordinate_system=query_coordinate_system,
            target_coordinate_system=target_coordinate_system,
        )

        identity = matched_pairs / aligned_pairs if aligned_pairs else 0.0
        longest = max(len(query), len(target))
        coverage = aligned_pairs / longest if longest else 0.0

        return SequenceComparisonResult(
            query_length=len(query),
            target_length=len(target),
            aligned_length=aligned_pairs,
            identity=identity,
            coverage=coverage,
            query_coordinate_system=query_coordinate_system,
            target_coordinate_system=target_coordinate_system,
            differences=differences,
            alignment_blocks=query_blocks,
            aligned_query=query_gapped,
            aligned_target=target_gapped,
        )

    @staticmethod
    def _alignment_blocks(alignment: object) -> list[dict[str, int]]:
        """Convert BioPython aligned segments to 1-based inclusive blocks."""
        blocks: list[dict[str, int]] = []
        query_segments, target_segments = alignment.aligned  # type: ignore[attr-defined]
        for (query_start, query_end), (target_start, target_end) in zip(
            query_segments, target_segments, strict=True
        ):
            blocks.append(
                {
                    "query_start": int(query_start) + 1,
                    "query_end": int(query_end),
                    "target_start": int(target_start) + 1,
                    "target_end": int(target_end),
                }
            )
        return blocks

    @staticmethod
    def _difference(
        difference_type: SequenceDifferenceType,
        *,
        query_start: int | None,
        query_end: int | None,
        target_start: int | None,
        target_end: int | None,
        query_residues: str | None,
        target_residues: str | None,
        query_coordinate_system: object,
        target_coordinate_system: object,
    ) -> SequenceDifference:
        # Positions are only emitted together with their coordinate frame; an
        # unknown frame means the position is intentionally left null.
        if query_coordinate_system is None:
            query_start = None
            query_end = None
        if target_coordinate_system is None:
            target_start = None
            target_end = None
        return SequenceDifference(
            type=difference_type,
            query_start=query_start,
            query_end=query_end,
            target_start=target_start,
            target_end=target_end,
            query_residues=query_residues,
            target_residues=target_residues,
            query_coordinate_system=query_coordinate_system,
            target_coordinate_system=target_coordinate_system,
        )

    def _walk_alignment(
        self,
        query_gapped: str,
        target_gapped: str,
        *,
        query_coordinate_system: object,
        target_coordinate_system: object,
    ) -> tuple[list[SequenceDifference], int, int]:
        """Walk gapped alignment strings into typed differences and counts.

        Returns ``(differences, matched_pairs, aligned_pairs)`` where
        ``aligned_pairs`` counts columns with a residue in both sequences and
        ``matched_pairs`` counts identical residue pairs.
        """
        differences: list[SequenceDifference] = []
        matched_pairs = 0
        aligned_pairs = 0
        query_position = 0
        target_position = 0
        index = 0
        length = len(query_gapped)

        while index < length:
            query_symbol = query_gapped[index]
            target_symbol = target_gapped[index]

            if query_symbol != "-" and target_symbol != "-":
                query_position += 1
                target_position += 1
                aligned_pairs += 1
                if query_symbol == target_symbol:
                    matched_pairs += 1
                else:
                    differences.append(
                        self._difference(
                            SequenceDifferenceType.SUBSTITUTION,
                            query_start=query_position,
                            query_end=query_position,
                            target_start=target_position,
                            target_end=target_position,
                            query_residues=query_symbol,
                            target_residues=target_symbol,
                            query_coordinate_system=query_coordinate_system,
                            target_coordinate_system=target_coordinate_system,
                        )
                    )
                index += 1
            elif query_symbol == "-":
                # Gap in the query: target residues inserted relative to query.
                start = index
                while index < length and query_gapped[index] == "-":
                    index += 1
                run = target_gapped[start:index]
                differences.append(
                    self._difference(
                        SequenceDifferenceType.INSERTION,
                        query_start=None,
                        query_end=None,
                        target_start=target_position + 1,
                        target_end=target_position + len(run),
                        query_residues=None,
                        target_residues=run,
                        query_coordinate_system=query_coordinate_system,
                        target_coordinate_system=target_coordinate_system,
                    )
                )
                target_position += len(run)
            else:
                # Gap in the target: query residues deleted relative to target.
                start = index
                while index < length and target_gapped[index] == "-":
                    index += 1
                run = query_gapped[start:index]
                differences.append(
                    self._difference(
                        SequenceDifferenceType.DELETION,
                        query_start=query_position + 1,
                        query_end=query_position + len(run),
                        target_start=None,
                        target_end=None,
                        query_residues=run,
                        target_residues=None,
                        query_coordinate_system=query_coordinate_system,
                        target_coordinate_system=target_coordinate_system,
                    )
                )
                query_position += len(run)

        return differences, matched_pairs, aligned_pairs
