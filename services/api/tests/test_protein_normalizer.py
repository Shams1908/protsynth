"""Unit tests for the concrete protein normalizer."""

from __future__ import annotations

import pytest

from app.integrations.uniprot.schemas import UniProtEntryPayload
from app.pipelines.normalization.protein_normalizer import (
    NormalizedProteinRecord,
    ProteinNormalizer,
)
from app.utils.sequence import sequence_checksum
from tests.fixtures.uniprot_fixtures import VALID_ACCESSION, VALID_SEQUENCE


def make_entry(**overrides: object) -> UniProtEntryPayload:
    payload: dict[str, object] = {
        "primary_accession": VALID_ACCESSION,
        "protein_name": "Synthetic Fixture Kinase",
        "organism_name": "Escherichia coli",
        "sequence": VALID_SEQUENCE,
        "gene_names": ["synK"],
        "raw_annotations": {"provenance": {"source_url": "https://example.invalid/x"}},
        "source": "uniprot",
    }
    payload.update(overrides)
    return UniProtEntryPayload(**payload)


def test_normalize_maps_metadata() -> None:
    record = ProteinNormalizer().normalize_uniprot_entry(make_entry())
    assert isinstance(record, NormalizedProteinRecord)
    assert record.accession == VALID_ACCESSION
    assert record.name == "Synthetic Fixture Kinase"
    assert record.organism == "Escherichia coli"
    assert record.gene_names == ["synK"]
    assert record.source == "uniprot"


def test_normalize_computes_length_and_checksum() -> None:
    record = ProteinNormalizer().normalize_uniprot_entry(make_entry())
    assert record.sequence == VALID_SEQUENCE
    assert record.sequence_length == len(VALID_SEQUENCE)
    assert record.sequence_checksum == sequence_checksum(VALID_SEQUENCE)


def test_normalize_preserves_source_metadata() -> None:
    record = ProteinNormalizer().normalize_uniprot_entry(make_entry())
    assert record.annotations["provenance"]["source_url"] == "https://example.invalid/x"


def test_normalize_normalizes_sequence_formatting() -> None:
    entry = make_entry(sequence=">header\nmkta yia\nkqr")
    record = ProteinNormalizer().normalize_uniprot_entry(entry)
    assert record.sequence == "MKTAYIAKQR"
    assert record.sequence_length == 10


def test_normalize_rejects_invalid_residues() -> None:
    with pytest.raises(ValueError, match="Invalid amino acid"):
        ProteinNormalizer().normalize_uniprot_entry(make_entry(sequence="MKTAY123"))


def test_normalize_handles_missing_sequence() -> None:
    record = ProteinNormalizer().normalize_uniprot_entry(make_entry(sequence=None))
    assert record.sequence is None
    assert record.sequence_length is None
    assert record.sequence_checksum is None


def test_normalize_handles_empty_sequence() -> None:
    record = ProteinNormalizer().normalize_uniprot_entry(make_entry(sequence="   "))
    assert record.sequence is None
    assert record.sequence_length is None
    assert record.sequence_checksum is None


def test_normalize_copies_gene_names_list() -> None:
    genes = ["synK"]
    record = ProteinNormalizer().normalize_uniprot_entry(make_entry(gene_names=genes))
    genes.append("mutated")
    assert record.gene_names == ["synK"]
