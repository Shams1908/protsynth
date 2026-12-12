"""BL-13 batch processing tests (inline executor, deterministic)."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.deps import get_batch_executor
from app.core.exceptions import BatchValidationError, ExternalIntegrationError
from app.domain.enums import BatchItemStatus, BatchJobStatus
from app.integrations.uniprot.schemas import UniProtEntryPayload
from app.models.batch import BatchJob, BatchJobItem
from app.modules.batch.executor import (
    BatchExecutor,
    InlineBatchExecutor,
    recover_interrupted_batches,
)
from app.modules.batch.runner import BatchRunner
from app.modules.batch.service import MAX_BATCH_ITEMS, BatchService
from app.pipelines.ingestion.protein_ingestion import ProteinIngestionPipeline
from app.pipelines.normalization.protein_normalizer import ProteinNormalizer
from app.repositories.batch_repository import BatchRepository
from app.schemas.batch import BatchCreateRequest, BatchItemInput
from tests.fixtures.uniprot_fixtures import (
    SECOND_ACCESSION,
    SECOND_SEQUENCE,
    VALID_ACCESSION,
    MockUniProtClient,
)

MISSING = "MISSING_ACC_99999"


class FlakyClient(MockUniProtClient):
    """Delegates to the deterministic mock but can fail selected accessions."""

    def __init__(self) -> None:
        super().__init__()
        self._entries[SECOND_ACCESSION] = UniProtEntryPayload(
            primary_accession=SECOND_ACCESSION,
            protein_name="Second Synthetic Target",
            organism_name="Escherichia coli",
            sequence=SECOND_SEQUENCE,
            gene_names=[],
            raw_annotations={},
            source="uniprot_mock",
        )
        self.failing: set[str] = set()

    async def fetch_by_accession(self, accession: str):  # type: ignore[no-untyped-def]
        if accession in self.failing:
            raise ExternalIntegrationError("uniprot", "temporary upstream outage")
        return await super().fetch_by_accession(accession)


class NoopExecutor(BatchExecutor):
    async def schedule(self, batch_id: str) -> None:
        # Deliberately does not run, leaving the job queued for lifecycle tests.
        return None


def pipeline(client: MockUniProtClient | None = None) -> ProteinIngestionPipeline:
    return ProteinIngestionPipeline(
        client=client or MockUniProtClient(), normalizer=ProteinNormalizer()
    )


def use_inline(client: TestClient, db: Session, mock: MockUniProtClient | None = None) -> None:
    client.app.dependency_overrides[get_batch_executor] = lambda: InlineBatchExecutor(  # type: ignore[attr-defined]
        db, pipeline(mock)
    )


def use_noop(client: TestClient) -> None:
    client.app.dependency_overrides[get_batch_executor] = lambda: NoopExecutor()  # type: ignore[attr-defined]


def test_empty_submission_is_rejected(client: TestClient, db_session: Session) -> None:
    use_inline(client, db_session)
    response = client.post("/api/v1/batches", json={"items": []})
    assert response.status_code == 422


def test_batch_size_limit_is_enforced(client: TestClient, db_session: Session) -> None:
    use_inline(client, db_session)
    items = [{"accession": f"ACC_{index}"} for index in range(MAX_BATCH_ITEMS + 1)]
    response = client.post("/api/v1/batches", json={"items": items})
    assert response.status_code == 422
    # The request schema rejects the oversized list before it reaches the
    # service. The response is still a clear validation payload.
    body = response.json()
    assert body
    assert any(
        "items" in [str(part) for part in error.get("loc", [])]
        for error in body.get("detail", [])
    )


def test_batch_of_exactly_max_items_is_accepted(
    client: TestClient, db_session: Session
) -> None:
    use_noop(client)
    items = [{"accession": f"ACC_{index}"} for index in range(MAX_BATCH_ITEMS)]
    response = client.post("/api/v1/batches", json={"items": items})
    assert response.status_code == 201, response.text
    assert response.json()["total_items"] == MAX_BATCH_ITEMS


def test_service_still_rejects_oversized_request_as_defense_in_depth() -> None:
    # Bypass the Pydantic list constraint to prove the service-level guard
    # remains in place if a caller constructs the model without validation.
    oversized = BatchCreateRequest.model_construct(
        job_type="protein_ingestion",
        items=[BatchItemInput(accession=f"ACC_{index}") for index in range(MAX_BATCH_ITEMS + 1)],
        idempotency_key=None,
        submitted_by=None,
    )
    with pytest.raises(BatchValidationError) as excinfo:
        BatchService._validate(oversized)
    assert excinfo.value.code == "INVALID_BATCH"
    assert excinfo.value.details["limit"] == MAX_BATCH_ITEMS


def test_malformed_accession_is_rejected(client: TestClient, db_session: Session) -> None:
    use_inline(client, db_session)
    response = client.post(
        "/api/v1/batches",
        json={"items": [{"accession": VALID_ACCESSION}, {"accession": "bad accession!"}]},
    )
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "INVALID_BATCH"
    assert body["error"]["details"]["invalid_items"][0]["index"] == 1


def test_partial_success_and_item_outcomes(client: TestClient, db_session: Session) -> None:
    use_inline(client, db_session)
    response = client.post(
        "/api/v1/batches",
        json={
            "job_type": "protein_ingestion",
            "items": [{"accession": VALID_ACCESSION}, {"accession": MISSING}],
        },
    )
    assert response.status_code == 201, response.text
    job = response.json()
    assert job["status"] == "completed_with_errors"
    assert job["total_items"] == 2
    assert job["completed_items"] == 1
    assert job["failed_items"] == 1
    assert job["progress"] == 1.0

    detail = client.get(f"/api/v1/batches/{job['id']}").json()
    by_key = {item["item_key"]: item for item in detail["items"]}
    assert by_key[VALID_ACCESSION]["status"] == "completed"
    assert by_key[VALID_ACCESSION]["result_payload"]["ingestion_status"] in {
        "created",
        "updated",
        "unchanged",
    }
    assert by_key[MISSING]["status"] == "failed"
    assert by_key[MISSING]["error_code"] == "PROTEIN_NOT_FOUND"
    # A permanent "not found" error must not be retryable.
    assert by_key[MISSING]["retryable"] is False


def test_duplicate_items_are_skipped(client: TestClient, db_session: Session) -> None:
    use_inline(client, db_session)
    response = client.post(
        "/api/v1/batches",
        json={"items": [{"accession": VALID_ACCESSION}, {"accession": VALID_ACCESSION.lower()}]},
    )
    job = response.json()
    assert job["total_items"] == 2
    assert job["completed_items"] == 1
    assert job["skipped_items"] == 1
    assert job["status"] == "completed"

    detail = client.get(f"/api/v1/batches/{job['id']}").json()
    skipped = [item for item in detail["items"] if item["status"] == "skipped"]
    assert len(skipped) == 1
    assert skipped[0]["error_code"] == "DUPLICATE_ITEM"


def test_idempotency_key_returns_existing_job(client: TestClient, db_session: Session) -> None:
    use_noop(client)
    payload = {
        "items": [{"accession": VALID_ACCESSION}],
        "idempotency_key": "submit-once-1",
    }
    first = client.post("/api/v1/batches", json=payload).json()
    second = client.post("/api/v1/batches", json=payload).json()
    assert first["id"] == second["id"]
    total = db_session.query(BatchJob).count()
    assert total == 1


def test_retry_only_requeues_retryable_failures(
    client: TestClient, db_session: Session
) -> None:
    mock = FlakyClient()
    mock.failing = {SECOND_ACCESSION}
    use_inline(client, db_session, mock)

    created = client.post(
        "/api/v1/batches",
        json={"items": [{"accession": VALID_ACCESSION}, {"accession": SECOND_ACCESSION}]},
    ).json()
    assert created["status"] == "completed_with_errors"

    detail = client.get(f"/api/v1/batches/{created['id']}").json()
    successful = next(i for i in detail["items"] if i["item_key"] == VALID_ACCESSION)
    assert successful["attempts"] == 1

    # Upstream recovers, then retry.
    mock.failing = set()
    retried = client.post(f"/api/v1/batches/{created['id']}/retry")
    assert retried.status_code == 200, retried.text
    assert retried.json()["status"] == "completed"

    after = client.get(f"/api/v1/batches/{created['id']}").json()
    by_key = {item["item_key"]: item for item in after["items"]}
    assert by_key[VALID_ACCESSION]["status"] == "completed"
    # The previously successful item is never re-run.
    assert by_key[VALID_ACCESSION]["attempts"] == 1


def test_retry_without_eligible_items_is_rejected(
    client: TestClient, db_session: Session
) -> None:
    use_inline(client, db_session)
    created = client.post(
        "/api/v1/batches", json={"items": [{"accession": MISSING}]}
    ).json()
    assert created["status"] == "failed"
    response = client.post(f"/api/v1/batches/{created['id']}/retry")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_BATCH_TRANSITION"


def test_cancel_queued_job(client: TestClient, db_session: Session) -> None:
    use_noop(client)
    created = client.post(
        "/api/v1/batches", json={"items": [{"accession": VALID_ACCESSION}]}
    ).json()
    assert created["status"] == "queued"

    cancelled = client.post(f"/api/v1/batches/{created['id']}/cancel")
    assert cancelled.status_code == 200, cancelled.text
    body = cancelled.json()
    assert body["status"] == "cancelled"
    assert body["cancel_requested"] is True

    detail = client.get(f"/api/v1/batches/{created['id']}").json()
    assert detail["items"][0]["status"] == BatchItemStatus.CANCELLED.value


def test_cancel_completed_job_is_rejected(client: TestClient, db_session: Session) -> None:
    use_inline(client, db_session)
    created = client.post(
        "/api/v1/batches", json={"items": [{"accession": VALID_ACCESSION}]}
    ).json()
    assert created["status"] == BatchJobStatus.COMPLETED.value
    response = client.post(f"/api/v1/batches/{created['id']}/cancel")
    assert response.status_code == 409


def test_batch_listing_and_missing_job(client: TestClient, db_session: Session) -> None:
    use_noop(client)
    client.post("/api/v1/batches", json={"items": [{"accession": VALID_ACCESSION}]})
    listing = client.get("/api/v1/batches")
    assert listing.status_code == 200
    assert listing.json()["total"] == 1

    assert client.get("/api/v1/batches/does-not-exist").status_code == 404


# ---------------------------------------------------------------------------
# FIX 1: startup recovery of queued and running jobs
# ---------------------------------------------------------------------------
def _create_queued_job(client: TestClient, accessions: list[str]) -> str:
    use_noop(client)
    response = client.post(
        "/api/v1/batches", json={"items": [{"accession": key} for key in accessions]}
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == BatchJobStatus.QUEUED.value
    return body["id"]


def _mark_job_running(db_session: Session, batch_id: str) -> None:
    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    job.status = BatchJobStatus.RUNNING.value
    job.started_at = datetime.now(UTC)
    db_session.commit()


def _items(db_session: Session, batch_id: str) -> list[BatchJobItem]:
    db_session.expire_all()
    return list(
        db_session.scalars(
            select(BatchJobItem)
            .where(BatchJobItem.batch_id == batch_id)
            .order_by(BatchJobItem.sequence_index)
        ).all()
    )


def test_recovery_recovers_queued_job_interrupted_before_runner(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])

    recover_interrupted_batches(db_session)

    db_session.expire_all()
    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    assert job.status == BatchJobStatus.FAILED.value
    assert job.completed_at is not None
    assert job.completed_items == 0

    item = _items(db_session, batch_id)[0]
    assert item.status == BatchItemStatus.FAILED.value
    assert item.retryable is True
    assert item.error_code == "INTERRUPTED"


def test_recovery_recovers_running_job_interrupted_by_restart(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    _mark_job_running(db_session, batch_id)

    recover_interrupted_batches(db_session)

    db_session.expire_all()
    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    assert job.status == BatchJobStatus.FAILED.value

    item = _items(db_session, batch_id)[0]
    assert item.status == BatchItemStatus.FAILED.value
    assert item.retryable is True
    assert item.error_code == "INTERRUPTED"


def test_recovery_preserves_completed_failed_and_skipped_items(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(
        client, [VALID_ACCESSION, SECOND_ACCESSION, "THIRD_ACC", "FOURTH_ACC"]
    )
    _mark_job_running(db_session, batch_id)
    items = _items(db_session, batch_id)

    now = datetime.now(UTC)
    items[0].status = BatchItemStatus.COMPLETED.value
    items[0].retryable = False
    items[0].result_payload = {"protein_id": "preserved-protein"}
    items[0].finished_at = now
    items[1].status = BatchItemStatus.FAILED.value
    items[1].retryable = False
    items[1].error_code = "PROTEIN_NOT_FOUND"
    items[1].finished_at = now
    items[2].status = BatchItemStatus.PENDING.value
    items[3].status = BatchItemStatus.SKIPPED.value
    items[3].retryable = False
    db_session.commit()

    recover_interrupted_batches(db_session)
    db_session.expire_all()

    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    recovered = _items(db_session, batch_id)

    # Completed and skipped rows are untouched; their results survive.
    assert recovered[0].status == BatchItemStatus.COMPLETED.value
    assert recovered[0].result_payload == {"protein_id": "preserved-protein"}
    assert recovered[1].status == BatchItemStatus.FAILED.value
    assert recovered[1].retryable is False
    assert recovered[1].error_code == "PROTEIN_NOT_FOUND"
    assert recovered[2].status == BatchItemStatus.FAILED.value
    assert recovered[2].retryable is True
    assert recovered[2].error_code == "INTERRUPTED"
    assert recovered[3].status == BatchItemStatus.SKIPPED.value

    # Counters are recomputed from persisted item state.
    assert job.completed_items == 1
    assert job.failed_items == 2
    assert job.skipped_items == 1
    assert job.status == BatchJobStatus.FAILED.value
    assert job.status != BatchJobStatus.COMPLETED.value


def test_recovered_job_can_be_retried_successfully(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    recover_interrupted_batches(db_session)

    # The upstream is reachable again for the retry.
    use_inline(client, db_session)
    response = client.post(f"/api/v1/batches/{batch_id}/retry")
    assert response.status_code == 200, response.text
    assert response.json()["status"] == BatchJobStatus.COMPLETED.value

    item = _items(db_session, batch_id)[0]
    assert item.status == BatchItemStatus.COMPLETED.value
    assert item.attempts == 1


def test_recovery_is_idempotent(client: TestClient, db_session: Session) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    recover_interrupted_batches(db_session)
    db_session.expire_all()
    first_job = db_session.get(BatchJob, batch_id)
    assert first_job is not None
    first_status = first_job.status
    first_item = _items(db_session, batch_id)[0]
    first_item_state = (first_item.status, first_item.retryable, first_item.error_code)

    recover_interrupted_batches(db_session)
    db_session.expire_all()
    second_job = db_session.get(BatchJob, batch_id)
    assert second_job is not None
    second_item = _items(db_session, batch_id)[0]

    assert second_job.status == first_status
    assert (second_item.status, second_item.retryable, second_item.error_code) == (
        first_item_state
    )
    assert second_item.attempts == 0


def test_recovery_does_not_restart_terminal_jobs(
    client: TestClient, db_session: Session
) -> None:
    use_inline(client, db_session)
    created = client.post(
        "/api/v1/batches", json={"items": [{"accession": VALID_ACCESSION}]}
    ).json()
    assert created["status"] == BatchJobStatus.COMPLETED.value

    recover_interrupted_batches(db_session)

    db_session.expire_all()
    job = db_session.get(BatchJob, created["id"])
    assert job is not None
    assert job.status == BatchJobStatus.COMPLETED.value
    item = _items(db_session, created["id"])[0]
    assert item.status == BatchItemStatus.COMPLETED.value


def test_recovery_never_reports_unfinished_work_as_completed(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION, SECOND_ACCESSION])
    recover_interrupted_batches(db_session)
    db_session.expire_all()

    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    assert job.status != BatchJobStatus.COMPLETED.value
    assert job.completed_items == 0
    assert all(
        item.status == BatchItemStatus.FAILED.value
        for item in _items(db_session, batch_id)
    )


# ---------------------------------------------------------------------------
# FIX 2: concurrency-safe scheduling and item claiming
# ---------------------------------------------------------------------------
class CountingExecutor(BatchExecutor):
    """Counts schedule() calls without running the job."""

    def __init__(self) -> None:
        self.calls = 0

    async def schedule(self, batch_id: str) -> None:
        self.calls += 1


def test_retry_is_a_single_scheduler_decision(
    client: TestClient, db_session: Session
) -> None:
    mock = FlakyClient()
    mock.failing = {SECOND_ACCESSION}
    use_inline(client, db_session, mock)

    created = client.post(
        "/api/v1/batches",
        json={"items": [{"accession": VALID_ACCESSION}, {"accession": SECOND_ACCESSION}]},
    ).json()
    assert created["status"] == BatchJobStatus.COMPLETED_WITH_ERRORS.value

    executor = CountingExecutor()
    client.app.dependency_overrides[get_batch_executor] = lambda: executor  # type: ignore[attr-defined]
    mock.failing = set()

    first = client.post(f"/api/v1/batches/{created['id']}/retry")
    second = client.post(f"/api/v1/batches/{created['id']}/retry")

    assert first.status_code == 200, first.text
    assert second.status_code == 409
    # Only the winning retry scheduled a runner.
    assert executor.calls == 1


def test_job_claim_is_atomic_single_winner(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    repo = BatchRepository(db_session)

    assert repo.try_claim_job(batch_id, datetime.now(UTC)) is True
    db_session.commit()
    # A second scheduler cannot claim the now-running job.
    assert repo.try_claim_job(batch_id, datetime.now(UTC)) is False


def test_retry_transition_is_atomic_single_winner(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    job.status = BatchJobStatus.FAILED.value
    db_session.commit()

    repo = BatchRepository(db_session)
    retryable = {
        BatchJobStatus.COMPLETED_WITH_ERRORS.value,
        BatchJobStatus.FAILED.value,
        BatchJobStatus.CANCELLED.value,
    }
    assert repo.try_requeue_for_retry(batch_id, retryable) is True
    db_session.commit()
    # The job is now queued, so a second retry transition cannot win.
    assert repo.try_requeue_for_retry(batch_id, retryable) is False


def test_item_claim_is_conditional_and_atomic(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    repo = BatchRepository(db_session)
    item = _items(db_session, batch_id)[0]

    now = datetime.now(UTC)
    assert repo.claim_item(item.id, now) is True
    db_session.commit()
    # The item is no longer pending, so a second runner cannot claim it.
    assert repo.claim_item(item.id, now) is False

    db_session.expire_all()
    fresh = repo.get_item(item.id)
    assert fresh is not None
    assert fresh.status == BatchItemStatus.RUNNING.value
    assert fresh.attempts == 1


def test_completed_items_cannot_be_reclaimed_or_reexecuted(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    repo = BatchRepository(db_session)
    item = _items(db_session, batch_id)[0]
    item.status = BatchItemStatus.COMPLETED.value
    item.retryable = False
    db_session.commit()

    assert repo.claim_item(item.id, datetime.now(UTC)) is False


def test_counters_remain_consistent_after_item_transitions(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION, SECOND_ACCESSION])
    repo = BatchRepository(db_session)
    first, second = _items(db_session, batch_id)

    now = datetime.now(UTC)
    assert repo.claim_item(first.id, now) is True
    assert repo.claim_item(second.id, now) is True
    db_session.commit()

    db_session.expire_all()
    first = repo.get_item(first.id)
    second = repo.get_item(second.id)
    assert first is not None and second is not None
    first.status = BatchItemStatus.COMPLETED.value
    first.retryable = False
    second.status = BatchItemStatus.FAILED.value
    second.retryable = True
    db_session.commit()

    job = repo.recalculate_counts(batch_id)
    assert job is not None
    assert job.completed_items == 1
    assert job.failed_items == 1
    assert job.skipped_items == 0
    assert job.total_items == 2


# ---------------------------------------------------------------------------
# FIX 7: finalization refreshes state before choosing a status
# ---------------------------------------------------------------------------
def _run_finalize(db_session: Session, batch_id: str) -> None:
    runner = BatchRunner(db_session, pipeline())
    runner._finalize(batch_id)  # noqa: SLF001 - targeted finalization regression


def test_finalize_observes_late_cancellation(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    _mark_job_running(db_session, batch_id)
    item = _items(db_session, batch_id)[0]
    item.status = BatchItemStatus.COMPLETED.value
    item.retryable = False
    item.finished_at = datetime.now(UTC)
    db_session.commit()

    # Simulate a cancellation committed by another session after the runner's
    # last refresh: load the identity-map copy first, then update the row
    # without touching that in-memory instance.
    db_session.expire_all()
    stale = db_session.get(BatchJob, batch_id)
    assert stale is not None
    assert stale.cancel_requested is False
    db_session.execute(
        update(BatchJob)
        .where(BatchJob.id == batch_id)
        .values(cancel_requested=True)
        .execution_options(synchronize_session=False)
    )
    assert stale.cancel_requested is False  # in-memory copy is still stale

    _run_finalize(db_session, batch_id)

    db_session.expire_all()
    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    assert job.cancel_requested is True
    assert job.status == BatchJobStatus.CANCELLED.value
    assert job.completed_at is not None


def test_finalize_completes_fully_completed_job(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION])
    _mark_job_running(db_session, batch_id)
    item = _items(db_session, batch_id)[0]
    item.status = BatchItemStatus.COMPLETED.value
    item.retryable = False
    item.finished_at = datetime.now(UTC)
    db_session.commit()

    _run_finalize(db_session, batch_id)

    db_session.expire_all()
    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    assert job.status == BatchJobStatus.COMPLETED.value
    assert job.cancel_requested is False


def test_finalize_never_completes_a_job_with_unfinished_work(
    client: TestClient, db_session: Session
) -> None:
    batch_id = _create_queued_job(client, [VALID_ACCESSION, SECOND_ACCESSION])
    _mark_job_running(db_session, batch_id)
    first, _second = _items(db_session, batch_id)
    first.status = BatchItemStatus.COMPLETED.value
    first.retryable = False
    first.finished_at = datetime.now(UTC)
    db_session.commit()

    _run_finalize(db_session, batch_id)

    db_session.expire_all()
    job = db_session.get(BatchJob, batch_id)
    assert job is not None
    assert job.status == BatchJobStatus.RUNNING.value
    assert job.status != BatchJobStatus.COMPLETED.value
    assert job.completed_at is None