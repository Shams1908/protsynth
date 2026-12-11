"""Source snapshots are append-only: a newer capture never overwrites an older one."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models.source_snapshot import SourceSnapshot
from app.repositories.source_snapshot_repository import SourceSnapshotRepository


def test_second_snapshot_does_not_overwrite_the_first(db_session: Session) -> None:
    repo = SourceSnapshotRepository(db_session)

    first = repo.create(
        source_name="uniprot",
        source_identifier="SYNTH_P00001",
        retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
        content_hash="hash-v1",
        payload={"sequence": "MKTAYIAKQR"},
        publication_status="active",
    )
    db_session.commit()
    first_id = first.id

    second = repo.create(
        source_name="uniprot",
        source_identifier="SYNTH_P00001",
        retrieved_at=datetime(2026, 6, 1, tzinfo=UTC),
        content_hash="hash-v2",
        payload={"sequence": "MKTAYIAKQRQ"},
        publication_status="corrected",
    )
    db_session.commit()

    latest = repo.get_latest_for_source("uniprot", "SYNTH_P00001")
    assert latest is not None
    assert latest.id == second.id
    assert latest.content_hash == "hash-v2"
    assert latest.publication_status == "corrected"

    original = db_session.get(SourceSnapshot, first_id)
    assert original is not None
    assert original.content_hash == "hash-v1"
    assert original.payload == {"sequence": "MKTAYIAKQR"}
    assert original.publication_status == "active"


def test_latest_snapshot_is_scoped_to_the_source(db_session: Session) -> None:
    repo = SourceSnapshotRepository(db_session)
    repo.create(
        source_name="uniprot",
        source_identifier="A",
        retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
        content_hash="a",
    )
    repo.create(
        source_name="europe_pmc",
        source_identifier="A",
        retrieved_at=datetime(2026, 6, 1, tzinfo=UTC),
        content_hash="b",
    )
    db_session.commit()

    latest = repo.get_latest_for_source("uniprot", "A")
    assert latest is not None
    assert latest.content_hash == "a"
