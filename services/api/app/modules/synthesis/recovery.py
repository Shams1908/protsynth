"""Startup recovery for interrupted synthesis runs (status.md D-2 / P0-3).

A synthesis run whose process was killed mid-flight leaves ``ProcessingRun``
stuck ``running`` forever. This module marks *stale* runs failed so the audit
record is honest and retryable. It only touches ``run_type == "ai_synthesis"``
rows that are still ``running`` and whose ``started_at`` is older than a
threshold; completed runs and recent runs are never modified.

The recovery function accepts an injected session factory so tests never touch
the configured database (status.md D-1). It is intentionally not wired into
``app/main.py`` in this phase; see the Phase 3 handoff for the one-line startup
wiring.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.domain.enums import RunStatus
from app.models.processing_run import ProcessingRun

__all__ = [
    "INTERRUPTED_RUN_MAX_AGE",
    "SYNTHESIS_RUN_TYPE",
    "recover_interrupted_synthesis_runs",
]

logger = logging.getLogger(__name__)

SYNTHESIS_RUN_TYPE = "ai_synthesis"

#: A run that has been ``running`` for longer than this is considered abandoned.
INTERRUPTED_RUN_MAX_AGE = timedelta(minutes=10)


def _as_utc(value: datetime) -> datetime:
    """Compare safely across timezone-aware (PostgreSQL) and naive (SQLite) rows."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def recover_interrupted_synthesis_runs(
    session_factory: Callable[[], Session] = SessionLocal,
    *,
    now: datetime | None = None,
    max_age: timedelta = INTERRUPTED_RUN_MAX_AGE,
) -> int:
    """Mark stale, still-running synthesis runs as failed.

    Only ``run_type == "ai_synthesis"`` rows whose status is ``running`` and
    whose ``started_at`` is older than ``max_age`` are modified. The transition
    is idempotent and never rewrites a completed run. Returns the number of runs
    recovered. A not-yet-migrated database never prevents startup.
    """
    current_time = now or datetime.now(UTC)
    cutoff = current_time - max_age

    session = session_factory()
    try:
        candidates = list(
            session.scalars(
                select(ProcessingRun).where(
                    ProcessingRun.run_type == SYNTHESIS_RUN_TYPE,
                    ProcessingRun.status == RunStatus.RUNNING.value,
                    ProcessingRun.started_at.is_not(None),
                )
            ).all()
        )
        stale = [
            run
            for run in candidates
            if run.started_at is not None and _as_utc(run.started_at) < cutoff
        ]

        for run in stale:
            run.status = RunStatus.FAILED.value
            run.error_code = "INTERRUPTED"
            run.error_message = (
                "Synthesis was interrupted before completion (process restart or "
                "crash); retry to run it again."
            )
            run.retryable = True
            run.finished_at = current_time

        if stale:
            session.commit()
            logger.warning("Recovered %d interrupted synthesis run(s)", len(stale))
        return len(stale)
    except Exception:
        # Missing tables (before the first migration) or an unavailable database
        # must never prevent the API from starting.
        session.rollback()
        logger.warning("Synthesis recovery skipped (database not ready).")
        return 0
    finally:
        session.close()