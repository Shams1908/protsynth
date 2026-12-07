"""FastAPI dependency injection helpers."""

from collections.abc import Generator

from sqlalchemy.orm import Session

from app.ai.providers.agnes_provider import AgnesProvider
from app.ai.providers.base import AIProvider
from app.ai.providers.mock_provider import MockAIProvider
from app.core.config import Settings, get_settings
from app.db.session import get_db


def get_db_session() -> Generator[Session, None, None]:
    yield from get_db()


def get_app_settings() -> Settings:
    return get_settings()


def get_ai_provider() -> AIProvider:
    """Resolve the configured AI provider from environment settings."""
    settings = get_settings()
    if settings.ai_provider.lower() == "agnes":
        return AgnesProvider(
            model=settings.agnes_model,
            api_base_url=settings.agnes_api_base_url,
            api_key=settings.agnes_api_key,
            timeout_seconds=settings.agnes_timeout_seconds,
        )
    return MockAIProvider(model=settings.agnes_model)
