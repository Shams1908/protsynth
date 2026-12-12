"""Tests for the P2 protein ingestion orchestration + persistence service.

All external access is replaced with deterministic in-process doubles; no live
network call is performed.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import (
    get_db_session,
    get_protein_ingestion_pipeline,
    get_protein_ingestion_service,
)
from app.main import create_app
from app.models.protein import Protein
from app.models.source_snapshot import SourceSnapshot
from app.modules.proteins.service import (
    InvalidAccessionError,
    ProteinIngestionService,
    ProteinNormalizationError,
    ProteinNotFoundError,
    extract_provenance,
    source_content_hash,
)
from app.pipelines.ingestion.protein_ingestion import ProteinIngestionPipeline
from app.pipelines.normalization.protein_normalizer import NormalizedProteinRecord
from app.repositories.protein_repository import ProteinRepository
from app.repositories.source_snapshot_repository import SourceSnapshotRepository
from app.utils.sequence import sequence_checksum
from tests.fixtures.uniprot_fixtures import (
    MISSING_ACCESSION,
    VALID_ACCESSION,
    VALID_SEQUENCE,
    MockUniProtClient,
)

FIXED_RETRIEVED_AT = datetime(2026, 3, 4, 5, 6, 7, tzinfo=UTC)
SOURCE_URL = f"https://rest.uniprot.org/uniprotkb/{VALID_ACCESSION}.json"


def make_record(
    accession: str = VALID_ACCESSION,
    *,
    name: str = "Synthetic Fixture Kinase",
    organism: str | None = "Escherichia coli",
    sequence: str | None = VALID_SEQUENCE,
    gene_names: list[str] | None = None,
    retrieved_at: datetime = FIXED_RETRIEVED_AT,
    source_url: str | None = SOURCE_URL,
    source: str = "uniprot",
    extra_annotations: dict[str, Any] | None = None,
) -> NormalizedProteinRecord:
    """Build a normalized record carrying UniProt-style retrieval provenance."""
    annotations: dict[str, Any] = {
        "provenance": {
            "source_name": source,
            "source_identifier": accession,
            "source_url": source_url,
            "retrieved_at": retrieved_at.isoformat(),
        },
        "entry_type": "UniProtKB reviewed",
    }
    if extra_annotations:
        annotations.update(extra_annotations)
    return NormalizedProteinRecord(
        accession=accession,
        name=name,
        organism=organism,
        sequence=sequence,
        sequence_length=len(sequence) if sequence else None,
        gene_names=gene_names if gene_names is not None else ["synK"],
        annotations=annotations,
        source=source,
        sequence_checksum=sequence_checksum(sequence) if sequence else None,
    )


class StubPipeline:
    """Async double implementing the P3 pipeline contract deterministically."""

    def __init__(self, records: dict[str, NormalizedProteinRecord | None]) -> None:
        self._records = records
        self.calls: list[str] = []

    async def ingest_accession(self, accession: str) -> NormalizedProteinRecord | None:
        self.calls.append(accession)
        return self._records.get(accession)

    async def ingest_search(
        self, query: str, organism: str | None = None, limit: int = 20
    ) -> list[NormalizedProteinRecord]:
        return []


def build_service(
    session: Session, records: dict[str, NormalizedProteinRecord | None]
) -> tuple[ProteinIngestionService, StubPipeline]:
    pipeline = StubPipeline(records)
    return ProteinIngestionService(session=session, pipeline=pipeline), pipeline


def count(session: Session, model: type[Any]) -> int:
    return int(session.scalar(select(func.count()).select_from(model)) or 0)


# ---------------------------------------------------------------------------
# Orchestration and dependencies
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_successful_ingestion_calls_pipeline(db_session: Session) -> None:
    service, pipeline = build_service(db_session, {VALID_ACCESSION: make_record()})
    await service.ingest_accession(VALID_ACCESSION)
    assert pipeline.calls == [VALID_ACCESSION]


@pytest.mark.asyncio
async def test_missing_accession_raises_not_found(db_session: Session) -> None:
    service, _ = build_service(db_session, {})
    with pytest.raises(ProteinNotFoundError):
        await service.ingest_accession(MISSING_ACCESSION)
    assert count(db_session, Protein) == 0


@pytest.mark.asyncio
async def test_invalid_accession_is_rejected_without_calling_pipeline(
    db_session: Session,
) -> None:
    service, pipeline = build_service(db_session, {})
    with pytest.raises(InvalidAccessionError):
        await service.ingest_accession("   ")
    with pytest.raises(InvalidAccessionError):
        await service.ingest_accession("bad accession!")
    assert pipeline.calls == []


@pytest.mark.asyncio
async def test_normalization_failure_propagates(db_session: Session) -> None:
    class BrokenPipeline:
        async def ingest_accession(self, accession: str) -> NormalizedProteinRecord | None:
            raise ValueError("Invalid amino acid symbol(s): '1'")

        async def ingest_search(
            self, query: str, organism: str | None = None, limit: int = 20
        ) -> list[NormalizedProteinRecord]:
            return []

    service = ProteinIngestionService(db_session, BrokenPipeline())  # type: ignore[arg-type]
    with pytest.raises(ProteinNormalizationError):
        await service.ingest_accession(VALID_ACCESSION)
    assert count(db_session, Protein) == 0


def test_ingestion_service_dependency_is_overridable(db_session: Session) -> None:
    app = create_app()
    app.dependency_overrides[get_db_session] = lambda: db_session
    pipeline = StubPipeline({VALID_ACCESSION: make_record()})
    app.dependency_overrides[get_protein_ingestion_pipeline] = lambda: pipeline

    @app.get("/__test__/ingest")
    async def _ingest(
        service: ProteinIngestionService = Depends(get_protein_ingestion_service),
    ) -> dict[str, Any]:
        result = await service.ingest_accession(VALID_ACCESSION)
        return {"protein_id": result.protein_id, "created": result.created}

    with TestClient(app) as test_client:
        response = test_client.get("/__test__/ingest")

    assert response.status_code == 200
    assert response.json()["created"] is True
    assert pipeline.calls == [VALID_ACCESSION]


# ---------------------------------------------------------------------------
# Protein persistence and idempotent upsert
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_ingestion_creates_protein_with_normalized_fields(db_session: Session) -> None:
    service, _ = build_service(db_session, {VALID_ACCESSION: make_record()})
    result = await service.ingest_accession(VALID_ACCESSION)

    assert result.created is True
    assert result.updated is False

    protein = db_session.scalar(select(Protein).where(Protein.accession == VALID_ACCESSION))
    assert protein is not None
    assert protein.id == result.protein_id
    assert protein.sequence == VALID_SEQUENCE
    assert protein.sequence_length == len(VALID_SEQUENCE)
    assert protein.sequence_checksum == sequence_checksum(VALID_SEQUENCE)
    assert protein.gene_names == ["synK"]
    assert protein.source == "uniprot"
    assert protein.retrieved_at is not None
    assert result.retrieved_at == FIXED_RETRIEVED_AT
    assert result.retrieved_at.tzinfo is not None


@pytest.mark.asyncio
async def test_repeated_identical_ingestion_is_idempotent(db_session: Session) -> None:
    service, _ = build_service(db_session, {VALID_ACCESSION: make_record()})
    first = await service.ingest_accession(VALID_ACCESSION)
    second = await service.ingest_accession(VALID_ACCESSION)

    assert second.created is False
    assert second.updated is False
    assert second.protein_id == first.protein_id
    assert second.snapshot_id == first.snapshot_id
    assert second.snapshot_created is False

    assert count(db_session, Protein) == 1
    assert count(db_session, SourceSnapshot) == 1


@pytest.mark.asyncio
async def test_identical_content_with_new_retrieval_time_is_not_an_update(
    db_session: Session,
) -> None:
    first_record = make_record()
    service_one, _ = build_service(db_session, {VALID_ACCESSION: first_record})
    first = await service_one.ingest_accession(VALID_ACCESSION)

    stored = db_session.get(Protein, first.protein_id)
    assert stored is not None
    db_session.refresh(stored)
    retrieved_before = stored.retrieved_at

    second_record = make_record(retrieved_at=FIXED_RETRIEVED_AT + timedelta(hours=1))
    service_two, _ = build_service(db_session, {VALID_ACCESSION: second_record})
    assert source_content_hash(first_record) == source_content_hash(second_record)
    second = await service_two.ingest_accession(VALID_ACCESSION)

    assert second.updated is False
    assert second.snapshot_created is False
    assert second.protein_id == first.protein_id

    protein = db_session.get(Protein, first.protein_id)
    assert protein is not None
    db_session.refresh(protein)
    # Retrieval provenance is tracked by snapshots, not by mutating the protein.
    assert protein.retrieved_at == retrieved_before


@pytest.mark.asyncio
async def test_changed_sequence_updates_existing_protein(db_session: Session) -> None:
    service_one, _ = build_service(db_session, {VALID_ACCESSION: make_record()})
    first = await service_one.ingest_accession(VALID_ACCESSION)

    new_sequence = "MSTNPKPQRK"
    service_two, _ = build_service(
        db_session, {VALID_ACCESSION: make_record(sequence=new_sequence)}
    )
    second = await service_two.ingest_accession(VALID_ACCESSION)

    assert second.created is False
    assert second.updated is True
    assert second.protein_id == first.protein_id
    assert second.snapshot_created is True
    assert count(db_session, Protein) == 1
    assert count(db_session, SourceSnapshot) == 2

    protein = db_session.get(Protein, first.protein_id)
    assert protein is not None
    db_session.refresh(protein)
    assert protein.sequence == new_sequence
    assert protein.sequence_length == len(new_sequence)
    assert protein.sequence_checksum == sequence_checksum(new_sequence)


@pytest.mark.asyncio
async def test_missing_incoming_fields_do_not_erase_existing_data(db_session: Session) -> None:
    service_one, _ = build_service(db_session, {VALID_ACCESSION: make_record()})
    first = await service_one.ingest_accession(VALID_ACCESSION)

    partial = make_record(name="", organism=None, gene_names=[])
    service_two, _ = build_service(db_session, {VALID_ACCESSION: partial})
    await service_two.ingest_accession(VALID_ACCESSION)

    protein = db_session.get(Protein, first.protein_id)
    assert protein is not None
    db_session.refresh(protein)
    assert protein.name == "Synthetic Fixture Kinase"
    assert protein.organism == "Escherichia coli"
    assert protein.gene_names == ["synK"]


@pytest.mark.asyncio
async def test_changed_name_and_organism_are_updated(db_session: Session) -> None:
    service_one, _ = build_service(db_session, {VALID_ACCESSION: make_record()})
    first = await service_one.ingest_accession(VALID_ACCESSION)

    updated = make_record(name="Renamed Kinase", organism="Homo sapiens")
    service_two, _ = build_service(db_session, {VALID_ACCESSION: updated})
    second = await service_two.ingest_accession(VALID_ACCESSION)

    assert second.updated is True
    protein = db_session.get(Protein, first.protein_id)
    assert protein is not None
    db_session.refresh(protein)
    assert protein.name == "Renamed Kinase"
    assert protein.organism == "Homo sapiens"


@pytest.mark.asyncio
async def test_duplicate_accession_race_is_retried(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    service, _ = build_service(db_session, {VALID_ACCESSION: make_record()})

    original_upsert = ProteinRepository.upsert
    state = {"calls": 0}

    def flaky_upsert(self: ProteinRepository, *args: Any, **kwargs: Any) -> Any:
        state["calls"] += 1
        if state["calls"] == 1:
            raise IntegrityError("INSERT INTO proteins", {}, Exception("duplicate key"))
        return original_upsert(self, *args, **kwargs)

    monkeypatch.setattr(ProteinRepository, "upsert", flaky_upsert)

    result = await service.ingest_accession(VALID_ACCESSION)

    assert state["calls"] == 2
    assert result.created is True
    assert count(db_session, Protein) == 1
    # Session remains usable after the rolled-back race.
    assert db_session.scalar(select(Protein).where(Protein.accession == VALID_ACCESSION))


# ---------------------------------------------------------------------------
# Provenance and snapshots
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_snapshot_preserves_source_provenance(db_session: Session) -> None:
    service, _ = build_service(db_session, {VALID_ACCESSION: make_record()})
    result = await service.ingest_accession(VALID_ACCESSION)

    assert result.snapshot_created is True
    snapshot = db_session.get(SourceSnapshot, result.snapshot_id)
    assert snapshot is not None
    assert snapshot.source_name == "uniprot"
    assert snapshot.source_identifier == VALID_ACCESSION
    assert snapshot.source_url == SOURCE_URL
    assert snapshot.content_hash == result.content_hash
    # The raw normalized representation is retained on the snapshot.
    assert snapshot.payload is not None
    assert snapshot.payload["sequence"] == VALID_SEQUENCE
    assert snapshot.payload["annotations"]["provenance"]["source_url"] == SOURCE_URL


def test_extract_provenance_is_timezone_aware() -> None:
    provenance = extract_provenance(make_record())
    assert provenance.retrieved_at.tzinfo is not None
    assert provenance.retrieved_at == FIXED_RETRIEVED_AT
    assert provenance.source_identifier == VALID_ACCESSION
    assert provenance.source_url == SOURCE_URL


def test_extract_provenance_falls_back_without_inventing_source_fields() -> None:
    record = NormalizedProteinRecord(
        accession=VALID_ACCESSION,
        name="No Provenance",
        sequence=VALID_SEQUENCE,
        sequence_length=len(VALID_SEQUENCE),
        annotations={"fixture": True},
        source="uniprot_mock",
        sequence_checksum=sequence_checksum(VALID_SEQUENCE),
    )
    provenance = extract_provenance(record)
    assert provenance.source_name == "uniprot_mock"
    assert provenance.source_identifier == VALID_ACCESSION
    assert provenance.source_url is None
    assert provenance.retrieved_at.tzinfo is not None


@pytest.mark.asyncio
async def test_service_integrates_with_real_p3_pipeline_and_mock_client(
    db_session: Session,
) -> None:
    service = ProteinIngestionService(db_session, ProteinIngestionPipeline(MockUniProtClient()))
    result = await service.ingest_accession(VALID_ACCESSION)

    assert result.created is True
    protein = db_session.scalar(select(Protein).where(Protein.accession == VALID_ACCESSION))
    assert protein is not None
    assert protein.sequence_checksum == sequence_checksum(VALID_SEQUENCE)

    snapshot = db_session.get(SourceSnapshot, result.snapshot_id)
    assert snapshot is not None
    assert snapshot.source_identifier == VALID_ACCESSION
    assert snapshot.source_name == "uniprot_mock"
    assert snapshot.source_url is None
    assert result.retrieved_at.tzinfo is not None


# ---------------------------------------------------------------------------
# Transaction integrity
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_snapshot_failure_rolls_back_protein(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    service, _ = build_service(db_session, {VALID_ACCESSION: make_record()})

    def failing_create(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("snapshot write failed")

    monkeypatch.setattr(SourceSnapshotRepository, "create", failing_create)

    with pytest.raises(RuntimeError):
        await service.ingest_accession(VALID_ACCESSION)

    assert count(db_session, Protein) == 0
    assert count(db_session, SourceSnapshot) == 0
    # Session is rolled back and remains usable.
    assert db_session.scalar(select(Protein).where(Protein.accession == VALID_ACCESSION)) is None


@pytest.mark.asyncio
async def test_protein_failure_does_not_leave_orphan_snapshot(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    service, _ = build_service(db_session, {VALID_ACCESSION: make_record()})

    def failing_upsert(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("protein write failed")

    monkeypatch.setattr(ProteinRepository, "upsert", failing_upsert)

    with pytest.raises(RuntimeError):
        await service.ingest_accession(VALID_ACCESSION)

    assert count(db_session, Protein) == 0
    assert count(db_session, SourceSnapshot) == 0
