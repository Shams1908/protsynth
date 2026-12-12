"""Tests for the retrieval + normalization pipeline coordinator."""

from __future__ import annotations

import pytest

from app.pipelines.ingestion.protein_ingestion import ProteinIngestionPipeline
from app.utils.sequence import sequence_checksum
from tests.fixtures.uniprot_fixtures import (
    MISSING_ACCESSION,
    VALID_ACCESSION,
    VALID_SEQUENCE,
    MockUniProtClient,
)


@pytest.mark.asyncio
async def test_ingest_accession_returns_normalized_record() -> None:
    pipeline = ProteinIngestionPipeline(MockUniProtClient())
    record = await pipeline.ingest_accession(VALID_ACCESSION)

    assert record is not None
    assert record.accession == VALID_ACCESSION
    assert record.sequence == VALID_SEQUENCE
    assert record.sequence_length == len(VALID_SEQUENCE)
    assert record.sequence_checksum == sequence_checksum(VALID_SEQUENCE)


@pytest.mark.asyncio
async def test_ingest_missing_accession_returns_none() -> None:
    pipeline = ProteinIngestionPipeline(MockUniProtClient())
    assert await pipeline.ingest_accession(MISSING_ACCESSION) is None


@pytest.mark.asyncio
async def test_ingest_search_returns_normalized_records() -> None:
    pipeline = ProteinIngestionPipeline(MockUniProtClient())
    records = await pipeline.ingest_search("kinase", organism="Escherichia coli")

    assert len(records) == 1
    assert records[0].accession == VALID_ACCESSION
    assert records[0].sequence_checksum is not None
