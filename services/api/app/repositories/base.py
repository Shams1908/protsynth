"""Base repository abstraction over SQLAlchemy sessions."""

from typing import Generic, TypeVar

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.base import Base

ModelT = TypeVar("ModelT", bound=Base)


class BaseRepository(Generic[ModelT]):
    """Generic read/list repository for SQLAlchemy ORM models."""

    def __init__(self, session: Session, model: type[ModelT]) -> None:
        self.session = session
        self.model = model

    def get_by_id(self, entity_id: str) -> ModelT | None:
        return self.session.get(self.model, entity_id)

    def list_paginated(self, limit: int = 20, offset: int = 0) -> tuple[list[ModelT], int]:
        total = self.session.scalar(select(func.count()).select_from(self.model)) or 0
        stmt = select(self.model).limit(limit).offset(offset)
        items = list(self.session.scalars(stmt).all())
        return items, int(total)
