"""Recovery of stale ``running`` synthesis runs (status.md D-2).

The recovery function is tested directly with an injected session factory, so
these tests never touch the configured database.
"""

from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.db.base import Base
from app.models.processing_run import ProcessingRun
from app.modules.synthesis.recovery import recover_interrupted_synthesis_runs


@pytest.fixture()
def session_factory() -> Generator[sessionmaker, None, None]:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    try:
        yield factory
    finally:
        Base.metadata.drop_all(bind=engine)


def _add_run(factory: sessionmaker, **kwargs: object) -> str:
    session: Session = factory()
    try:
        run = ProcessingRun(**kwargs)
        session.add(run)
        session.commit()
        return run.id
    finally:
        session.close()


def test_stale_running_synthesis_run_is_failed_and_others_untouched(
    session_factory: sessionmaker,
) -> None:
    now = datetime.now(UTC)
    stale_id = _add_run(
        session_factory,
        run_type="ai_synthesis",
        status="running",
        started_at=now - timedelta(minutes=20),
    )
    recent_id = _add_run(
        session_factory,
        run_type="ai_synthesis",
        status="running",
        started_at=now - timedelta(minutes=1),
    )
    completed_id = _add_run(
        session_factory,
        run_type="ai_synthesis",
        status="completed",
        started_at=now - timedelta(hours=2),
        finished_at=now - timedelta(hours=1),
    )
    other_type_id = _add_run(
        session_factory,
        run_type="protein_ingestion",
        status="running",
        started_at=now - timedelta(hours=2),
    )

    recovered = recover_interrupted_synthesis_runs(session_factory, now=now)
    assert recovered == 1

    session: Session = session_factory()
    try:
        stale = session.get(ProcessingRun, stale_id)
        assert stale is not None
        assert stale.status == "failed"
        assert stale.error_code == "INTERRUPTED"
        assert stale.retryable is True
        assert stale.finished_at is not None

        recent = session.get(ProcessingRun, recent_id)
        assert recent is not None
        assert recent.status == "running"
        assert recent.error_code is None

        completed = session.get(ProcessingRun, completed_id)
        assert completed is not None
        assert completed.status == "completed"

        other_type = session.get(ProcessingRun, other_type_id)
        assert other_type is not None
        assert other_type.status == "running"

        # Idempotent: a second pass finds nothing to recover.
        assert recover_interrupted_synthesis_runs(session_factory, now=now) == 0
    finally:
        session.close()


def test_completed_runs_are_never_rewritten(session_factory: sessionmaker) -> None:
    now = datetime.now(UTC)
    completed_id = _add_run(
        session_factory,
        run_type="ai_synthesis",
        status="completed",
        started_at=now - timedelta(hours=3),
        finished_at=now - timedelta(hours=3) + timedelta(seconds=5),
        error_code=None,
    )

    assert recover_interrupted_synthesis_runs(session_factory, now=now) == 0

    session: Session = session_factory()
    try:
        completed = session.scalars(
            select(ProcessingRun).where(ProcessingRun.id == completed_id)
        ).one()
        assert completed.status == "completed"
        assert completed.error_code is None
    finally:
        session.close()