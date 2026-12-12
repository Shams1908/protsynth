"""Unit tests for deterministic FASTA parsing."""

from __future__ import annotations

import pytest

from app.utils.sequence import parse_fasta, sequence_checksum


def test_parse_single_record() -> None:
    records = parse_fasta(">sp|P00001|KINASE Synthetic kinase\nMKTAYIAKQR\n")
    assert len(records) == 1
    record = records[0]
    assert record.identifier == "sp|P00001|KINASE"
    assert record.description == "Synthetic kinase"
    assert record.sequence == "MKTAYIAKQR"
    assert record.length == 10


def test_parse_multiline_sequence_joins_lines() -> None:
    records = parse_fasta(">seq1\nMKTA\nYiAk\nqR\n")
    assert records[0].sequence == "MKTAYIAKQR"
    assert records[0].length == 10


def test_parse_multiple_records() -> None:
    fasta = ">seq1 first\nMKTA\n>seq2 second\nACDEFG\n"
    records = parse_fasta(fasta)
    assert [record.identifier for record in records] == ["seq1", "seq2"]
    assert records[0].sequence == "MKTA"
    assert records[1].sequence == "ACDEFG"


def test_parse_empty_sequence_record() -> None:
    records = parse_fasta(">empty\n>next\nACDE\n")
    assert records[0].sequence == ""
    assert records[0].length == 0
    assert records[0].checksum == sequence_checksum("")
    assert records[1].sequence == "ACDE"


def test_parse_ignores_blank_lines_and_surrounding_whitespace() -> None:
    fasta = "\n\n>seq1\n  MKTA  \n\n  YIAK\n\n"
    records = parse_fasta(fasta)
    assert records[0].sequence == "MKTAYIAK"


def test_parse_preserves_raw_sequence_for_traceability() -> None:
    records = parse_fasta(">seq1\nMkTa\nyIaK\n")
    assert records[0].raw_sequence == "MkTa\nyIaK"
    assert records[0].sequence == "MKTAYIAK"


def test_parse_accepts_ambiguous_residues() -> None:
    records = parse_fasta(">seq1\nACDEBXZJUO\n")
    assert records[0].sequence == "ACDEBXZJUO"


def test_parse_rejects_invalid_residues() -> None:
    with pytest.raises(ValueError, match="Invalid amino acid"):
        parse_fasta(">seq1\nACDE123\n")


def test_parse_requires_header() -> None:
    with pytest.raises(ValueError, match="before the first header"):
        parse_fasta("MKTAYIAKQR\n")


def test_parse_rejects_empty_header() -> None:
    with pytest.raises(ValueError, match="empty header"):
        parse_fasta(">\nMKTA\n")


def test_parse_empty_input_returns_no_records() -> None:
    assert parse_fasta("") == []
    assert parse_fasta("   \n\n") == []


def test_parsed_checksum_matches_normalized_sequence() -> None:
    records = parse_fasta(">seq1\nmktA yiaK\n")
    assert records[0].checksum == sequence_checksum("MKTAYIAK")
