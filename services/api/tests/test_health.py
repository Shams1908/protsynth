"""Tests for liveness and readiness probe endpoints."""

from fastapi.testclient import TestClient


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "ProtSynth API"


def test_readiness_endpoint(client: TestClient) -> None:
    response = client.get("/ready")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ready"
    assert data["database"] == "connected"


def test_health_exposes_only_non_sensitive_fields(client: TestClient) -> None:
    data = client.get("/health").json()
    # No credentials, connection strings, or infrastructure details are exposed.
    assert set(data.keys()) == {"status", "service", "version", "environment"}


def test_readiness_reports_unavailable_when_database_down(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setattr(
        "app.api.v1.endpoints.health.check_database_connectivity", lambda: False
    )

    response = client.get("/ready")

    assert response.status_code == 503
    data = response.json()
    assert data["status"] == "degraded"
    assert data["database"] == "unavailable"
