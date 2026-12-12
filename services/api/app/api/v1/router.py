"""Versioned API v1 router."""

from fastapi import APIRouter

from app.api.v1.endpoints import (
    analytics,
    batches,
    comparisons,
    constructs,
    copilot,
    dashboard,
    dossiers,
    evidence,
    literature,
    proteins,
    reviews,
    structures,
    synthesis,
)

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(proteins.router)
api_v1_router.include_router(dossiers.router)
api_v1_router.include_router(constructs.router)
api_v1_router.include_router(structures.router)
api_v1_router.include_router(evidence.router)
api_v1_router.include_router(literature.router)
api_v1_router.include_router(dashboard.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(comparisons.router)
api_v1_router.include_router(reviews.router)
api_v1_router.include_router(synthesis.router)
api_v1_router.include_router(copilot.router)
api_v1_router.include_router(batches.router)
