"""Unit tests for deterministic BioPython sequence utilities."""

import pytest

from app.utils.sequence import (
    ACCEPTED_AMINO_ACIDS,
    AMBIGUOUS_AMINO_ACIDS,
    STANDARD_AMINO_ACIDS,
    normalize_protein_sequence,
    sequence_checksum,
    summarize_protein_sequence,
)


def test_normalize_fasta_sequence() -> None:
    raw = ">sp|TEST|Synthetic test\nmkta yi\nakqr\n"
    assert normalize_protein_sequence(raw) == "MKTAYIAKQR"


def test_summarize_protein_sequence() -> None:
    summary = summarize_protein_sequence("ACDEFGHIK")
    assert summary.length == 9
    assert summary.molecular_weight_da is not None
    assert summary.molecular_weight_da > 0


def test_invalid_amino_acid_raises() -> None:
    with pytest.raises(ValueError, match="Invalid amino acid"):
        normalize_protein_sequence("ACDE123")


def test_alphabet_policy_is_explicit() -> None:
    assert len(STANDARD_AMINO_ACIDS) == 20
    assert AMBIGUOUS_AMINO_ACIDS == frozenset("BZXJUO")
    assert ACCEPTED_AMINO_ACIDS == STANDARD_AMINO_ACIDS | AMBIGUOUS_AMINO_ACIDS
    assert not (STANDARD_AMINO_ACIDS & AMBIGUOUS_AMINO_ACIDS)


def test_normalize_uppercases_lowercase_and_mixed_case() -> None:
    assert normalize_protein_sequence("acdefghik") == "ACDEFGHIK"
    assert normalize_protein_sequence("aCdEfGhIk") == "ACDEFGHIK"


def test_normalize_removes_whitespace_and_line_breaks() -> None:
    assert normalize_protein_sequence("ACDE FG\nHIK\tLM") == "ACDEFGHIKLM"
    assert normalize_protein_sequence("  ACDE  \n\n  FGHIK  ") == "ACDEFGHIK"


def test_normalize_accepts_ambiguous_residues_unchanged() -> None:
    assert normalize_protein_sequence("ACDEBXZJUO") == "ACDEBXZJUO"


@pytest.mark.parametrize("symbol", ["1", "-", "*", ".", "_", " "])
def test_normalize_rejects_invalid_symbols(symbol: str) -> None:
    if symbol == " ":
        # Whitespace is removed, not rejected.
        assert normalize_protein_sequence(f"ACDE{symbol}FGHIK") == "ACDEFGHIK"
        return
    with pytest.raises(ValueError, match="Invalid amino acid"):
        normalize_protein_sequence(f"ACDE{symbol}FGHIK")


def test_normalize_empty_sequence_returns_empty_string() -> None:
    assert normalize_protein_sequence("") == ""
    assert normalize_protein_sequence("   \n") == ""


def test_summarize_computes_length() -> None:
    summary = summarize_protein_sequence(">x\nmkta\nyiak\n")
    assert summary.cleaned_sequence == "MKTAYIAK"
    assert summary.length == 8


def test_summarize_empty_sequence_has_no_molecular_weight() -> None:
    summary = summarize_protein_sequence("")
    assert summary.length == 0
    assert summary.cleaned_sequence == ""
    assert summary.molecular_weight_da is None


def test_checksum_is_deterministic() -> None:
    first = sequence_checksum("MKTAYIAKQR")
    second = sequence_checksum("MKTAYIAKQR")
    assert first == second
    assert len(first) == 64
    assert set(first) <= set("0123456789abcdef")


def test_checksum_ignores_formatting() -> None:
    reference = sequence_checksum("MKTAYIAKQR")
    assert sequence_checksum(">sp|TEST|Synthetic\nmkta yia\nkqr\n") == reference
    assert sequence_checksum("mkta yiakqr") == reference
    assert sequence_checksum("  MKTAYIAKQR  ") == reference


def test_checksum_differs_for_different_sequences() -> None:
    assert sequence_checksum("ACDEFGHIK") != sequence_checksum("ACDEFGHIL")


def test_checksum_empty_sequence() -> None:
    assert sequence_checksum("") == sequence_checksum("   \n")
