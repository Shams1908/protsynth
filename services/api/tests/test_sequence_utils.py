"""Unit tests for deterministic BioPython sequence utilities."""

import pytest

from app.utils.sequence import normalize_protein_sequence, summarize_protein_sequence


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
