"""Deterministic contract tests for Vertical Slice 1 (zero external network calls)."""

import pytest

from app.pipelines.normalization.protein_normalizer import NormalizedProteinRecord
from app.utils.sequence import normalize_protein_sequence, summarize_protein_sequence
from tests.fixtures.uniprot_fixtures import (
    INVALID_SEQUENCE,
    MISSING_ACCESSION,
    VALID_ACCESSION,
    VALID_SEQUENCE,
    MockUniProtClient,
)


@pytest.mark.asyncio
async def test_mock_uniprot_returns_valid_entry() -> None:
    client = MockUniProtClient()
    entry = await client.fetch_by_accession(VALID_ACCESSION)
    assert entry is not None
    assert entry.primary_accession == VALID_ACCESSION
    assert entry.sequence == VALID_SEQUENCE


@pytest.mark.asyncio
async def test_mock_uniprot_returns_none_for_missing_accession() -> None:
    client = MockUniProtClient()
    entry = await client.fetch_by_accession(MISSING_ACCESSION)
    assert entry is None


def test_sequence_validation_accepts_valid_and_rejects_invalid() -> None:
    summary = summarize_protein_sequence(VALID_SEQUENCE)
    assert summary.cleaned_sequence == VALID_SEQUENCE
    assert summary.length == len(VALID_SEQUENCE)

    with pytest.raises(ValueError, match="Invalid amino acid"):
        normalize_protein_sequence(INVALID_SEQUENCE)


def test_normalized_protein_record_contract() -> None:
    record = NormalizedProteinRecord(
        accession=VALID_ACCESSION,
        name="Synthetic Fixture Kinase",
        organism="Escherichia coli",
        sequence=VALID_SEQUENCE,
        sequence_length=len(VALID_SEQUENCE),
        gene_names=["synK"],
        annotations={"fixture": True},
        source="uniprot_mock",
    )
    assert record.accession == VALID_ACCESSION
    assert record.sequence_length == 22
