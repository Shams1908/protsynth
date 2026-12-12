"""Unit tests for deterministic BioPython sequence comparison.

These tests assert actual biological and coordinate behaviour (residues,
1-based inclusive coordinates, orientation, identity/coverage), not merely that
the function executes.
"""

from __future__ import annotations

import pytest

from app.domain.enums import CoordinateSystem
from app.schemas.scientific_contracts import (
    SequenceComparisonProtocol,
    SequenceComparisonRequest,
    SequenceComparisonResult,
)
from app.utils.sequence_comparison import (
    DEFAULT_ALIGNMENT_CONFIG,
    AlignmentConfig,
    SequenceComparer,
)

QUERY_CS = CoordinateSystem.UNIPROT_CANONICAL
TARGET_CS = CoordinateSystem.CONSTRUCT_RELATIVE


def compare(
    query: str,
    target: str,
    *,
    with_coordinates: bool = True,
) -> SequenceComparisonResult:
    request = SequenceComparisonRequest(
        query_sequence=query,
        target_sequence=target,
        query_coordinate_system=QUERY_CS if with_coordinates else None,
        target_coordinate_system=TARGET_CS if with_coordinates else None,
    )
    return SequenceComparer().compare_sequences(request)


def test_comparer_implements_protocol() -> None:
    assert isinstance(SequenceComparer(), SequenceComparisonProtocol)


def test_alignment_config_is_explicit_and_deterministic() -> None:
    config = DEFAULT_ALIGNMENT_CONFIG
    assert config.mode == "global"
    assert config.match_score == 2.0
    assert config.mismatch_score == -1.0
    assert config.open_gap_score == -10.0
    assert config.extend_gap_score == -0.5
    assert isinstance(config, AlignmentConfig)


def test_identical_sequences_have_no_differences() -> None:
    result = compare("ACDEFGHIKL", "ACDEFGHIKL")
    assert result.identity == 1.0
    assert result.coverage == 1.0
    assert result.aligned_length == 10
    assert result.differences == []
    assert result.method == "biopython_pairwise"


def test_identical_lowercase_input_is_normalized_before_comparison() -> None:
    result = compare("acdefghikl", "ACDEFGHIKL")
    assert result.identity == 1.0
    assert result.differences == []


def test_single_substitution_coordinates_and_residues() -> None:
    result = compare("ACDE", "ACVE")
    assert len(result.differences) == 1
    difference = result.differences[0]
    assert difference.type == "substitution"
    assert difference.query_start == 3
    assert difference.query_end == 3
    assert difference.target_start == 3
    assert difference.target_end == 3
    assert difference.query_residues == "D"
    assert difference.target_residues == "V"
    assert difference.query_coordinate_system == QUERY_CS
    assert difference.target_coordinate_system == TARGET_CS
    assert result.identity == 0.75
    assert result.coverage == 1.0
    assert result.aligned_length == 4


def test_multiple_substitutions() -> None:
    result = compare("ACDEFGHIKL", "ACXEYGHIKL")
    assert [difference.query_start for difference in result.differences] == [3, 5]
    assert [difference.query_residues for difference in result.differences] == ["D", "F"]
    assert [difference.target_residues for difference in result.differences] == ["X", "Y"]
    assert result.identity == pytest.approx(8 / 10)


def test_insertion_in_target() -> None:
    result = compare("ACDE", "ACDXE")
    assert len(result.differences) == 1
    difference = result.differences[0]
    assert difference.type == "insertion"
    assert difference.query_start is None
    assert difference.query_end is None
    assert difference.query_residues is None
    assert difference.target_start == 4
    assert difference.target_end == 4
    assert difference.target_residues == "X"
    assert result.query_length == 4
    assert result.target_length == 5
    assert result.aligned_length == 4
    assert result.identity == 1.0
    assert result.coverage == pytest.approx(4 / 5)


def test_deletion_from_query() -> None:
    result = compare("ACDXE", "ACDE")
    assert len(result.differences) == 1
    difference = result.differences[0]
    assert difference.type == "deletion"
    assert difference.query_start == 4
    assert difference.query_end == 4
    assert difference.query_residues == "X"
    assert difference.target_start is None
    assert difference.target_end is None
    assert difference.target_residues is None
    assert result.query_length == 5
    assert result.target_length == 4
    assert result.aligned_length == 4
    assert result.identity == 1.0
    assert result.coverage == pytest.approx(4 / 5)


def test_multi_residue_insertion_is_one_difference() -> None:
    result = compare("ACDEFGHIKL", "ACDEFGHIKLMN")
    assert len(result.differences) == 1
    difference = result.differences[0]
    assert difference.type == "insertion"
    assert difference.target_start == 11
    assert difference.target_end == 12
    assert difference.target_residues == "MN"
    assert result.coverage == pytest.approx(10 / 12)


def test_alignment_blocks_are_one_based_inclusive() -> None:
    result = compare("ACDE", "ACDXE")
    assert result.alignment_blocks == [
        {"query_start": 1, "query_end": 3, "target_start": 1, "target_end": 3},
        {"query_start": 4, "query_end": 4, "target_start": 5, "target_end": 5},
    ]


def test_orientation_swaps_query_and_target_residues() -> None:
    forward = compare("ACDE", "ACVE").differences[0]
    reverse = compare("ACVE", "ACDE").differences[0]
    assert forward.query_residues == reverse.target_residues == "D"
    assert forward.target_residues == reverse.query_residues == "V"


def test_ambiguous_residues_are_compared_not_resolved() -> None:
    identical = compare("ACDXZ", "ACDXZ")
    assert identical.identity == 1.0
    assert identical.differences == []

    substituted = compare("ACDXE", "ACDYE")
    assert substituted.differences[0].query_residues == "X"
    assert substituted.differences[0].target_residues == "Y"


def test_empty_query_and_target() -> None:
    result = compare("", "")
    assert result.query_length == 0
    assert result.target_length == 0
    assert result.aligned_length == 0
    assert result.identity == 0.0
    assert result.coverage == 0.0
    assert result.differences == []
    assert result.alignment_blocks == []


def test_empty_query_is_a_full_insertion() -> None:
    result = compare("", "ACDE")
    assert len(result.differences) == 1
    difference = result.differences[0]
    assert difference.type == "insertion"
    assert difference.target_start == 1
    assert difference.target_end == 4
    assert difference.target_residues == "ACDE"
    assert result.identity == 0.0
    assert result.coverage == 0.0


def test_empty_target_is_a_full_deletion() -> None:
    result = compare("ACDE", "")
    assert len(result.differences) == 1
    difference = result.differences[0]
    assert difference.type == "deletion"
    assert difference.query_start == 1
    assert difference.query_end == 4
    assert difference.query_residues == "ACDE"
    assert result.identity == 0.0


def test_invalid_sequence_raises() -> None:
    with pytest.raises(ValueError, match="Invalid amino acid"):
        compare("ACDE123", "ACDE")


def test_missing_coordinate_system_omits_positions_but_keeps_residues() -> None:
    result = compare("ACDE", "ACDXE", with_coordinates=False)

    assert result.query_coordinate_system is None
    assert result.target_coordinate_system is None
    assert result.identity == 1.0
    difference = result.differences[0]
    assert difference.type == "insertion"
    assert difference.target_residues == "X"
    # No frame is known, so the position is deliberately null (never guessed).
    assert difference.target_start is None
    assert difference.target_end is None
    assert difference.target_coordinate_system is None


def test_comparison_is_deterministic_across_instances() -> None:
    first = compare("ACDEFGHIKL", "ACDXEFGHIKM").model_dump()
    second = compare("ACDEFGHIKL", "ACDXEFGHIKM").model_dump()
    assert first == second


def test_custom_alignment_config_is_honoured() -> None:
    compare_with_strict_gaps = SequenceComparer(
        AlignmentConfig(open_gap_score=-50.0, extend_gap_score=-10.0)
    )
    result = compare_with_strict_gaps.compare_sequences(
        SequenceComparisonRequest(
            query_sequence="ACDE",
            target_sequence="ACDXE",
            query_coordinate_system=QUERY_CS,
            target_coordinate_system=TARGET_CS,
        )
    )
    assert result.identity == 1.0
    assert len(result.differences) == 1


def test_terminal_truncation_is_deletions_without_false_substitutions() -> None:
    """A target that is an internal substring of the query truncates terminally.

    Query ``ACDEFGHIKL`` against target ``DEFGHIK``: the shared block is
    ``DEFGHIK`` (query 3-9, target 1-7), so the flanking ``AC`` and ``L`` must be
    represented as terminal gaps/deletions, never as internal substitutions.
    """
    result = compare("ACDEFGHIKL", "DEFGHIK")

    assert result.query_length == 10
    assert result.target_length == 7
    assert result.aligned_length == 7
    # Identity and coverage follow the module's documented definitions:
    # identity = identical aligned pairs / aligned pairs; coverage = aligned
    # pairs / max(query_length, target_length).
    assert result.identity == 1.0
    assert result.coverage == pytest.approx(7 / 10)

    # Only deletions; no substitutions are invented for the truncation.
    assert [difference.type for difference in result.differences] == ["deletion", "deletion"]

    n_terminal, c_terminal = result.differences
    assert n_terminal.query_start == 1
    assert n_terminal.query_end == 2
    assert n_terminal.query_residues == "AC"
    assert n_terminal.target_start is None
    assert n_terminal.target_end is None
    assert n_terminal.query_coordinate_system == QUERY_CS
    assert n_terminal.target_coordinate_system == TARGET_CS

    assert c_terminal.query_start == 10
    assert c_terminal.query_end == 10
    assert c_terminal.query_residues == "L"
    assert c_terminal.target_start is None
    assert c_terminal.target_end is None

    assert result.alignment_blocks == [
        {"query_start": 3, "query_end": 9, "target_start": 1, "target_end": 7}
    ]
