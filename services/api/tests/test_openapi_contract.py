"""Ensures the committed OpenAPI contract matches the running FastAPI app."""

from __future__ import annotations

import json
from pathlib import Path

from app.main import create_app

CONTRACT_PATH = (
    Path(__file__).resolve().parents[3]
    / "packages"
    / "contracts"
    / "openapi"
    / "openapi.json"
)


def test_openapi_contract_matches_running_app() -> None:
    exported = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
    assert exported == create_app().openapi()


def test_openapi_contract_exposes_phase_2b_routes() -> None:
    schema = create_app().openapi()
    paths = schema["paths"]
    assert "/api/v1/proteins/search" in paths
    assert "/api/v1/proteins/ingest" in paths
    assert "/api/v1/dossiers" in paths
    assert "/api/v1/dossiers/{dossier_id}" in paths
    assert "ProteinIngestionResponse" in schema["components"]["schemas"]
    assert "ProteinSearchResponse" in schema["components"]["schemas"]
    assert "DossierDetailRead" in schema["components"]["schemas"]


def test_openapi_contract_exposes_wave_2_routes() -> None:
    schema = create_app().openapi()
    paths = schema["paths"]
    assert "/api/v1/evidence" in paths
    assert "/api/v1/evidence/{evidence_id}" in paths
    assert "/api/v1/structures" in paths
    assert "/api/v1/structures/{structure_id}/coordinates" in paths
    assert "StructureCoordinatesRead" in schema["components"]["schemas"]


def test_openapi_contract_exposes_wave_3_routes() -> None:
    schema = create_app().openapi()
    paths = schema["paths"]
    assert "/api/v1/dashboard/summary" in paths
    assert "/api/v1/analytics/overview" in paths
    assert "DashboardSummaryRead" in schema["components"]["schemas"]
    assert "AnalyticsOverviewRead" in schema["components"]["schemas"]
