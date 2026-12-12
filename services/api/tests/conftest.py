"""Pytest fixtures using an isolated SQLite database for fast, deterministic tests."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.api.deps import get_db_session, get_protein_ingestion_pipeline
from app.db.base import Base
from app.main import create_app


class OfflinePipeline:
    """Deterministic pipeline double that performs no network I/O.

    The default ``client`` fixture wires this in so the regular suite never
    reaches a live scientific source. Tests needing specific behaviour build
    their own app/client with a purpose-built pipeline.
    """

    async def ingest_accession(self, accession: str) -> None:
        return None

    async def ingest_search(
        self, query: str, organism: str | None = None, limit: int = 20
    ) -> list[object]:
        return []


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db_session] = override_get_db
    app.dependency_overrides[get_protein_ingestion_pipeline] = lambda: OfflinePipeline()
    with TestClient(app) as test_client:
        yield test_client
