"""Base repository abstraction over SQLAlchemy sessions."""

from collections.abc import Sequence
from typing import Any, Generic, TypeVar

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

    def count_all(self) -> int:
        """Return the total number of persisted rows via a COUNT aggregate."""
        return int(self.session.scalar(select(func.count()).select_from(self.model)) or 0)

    def group_counts(self, column: Any) -> list[tuple[Any, int]]:
        """Group persisted rows by ``column`` and return ``(value, count)`` pairs.

        Aggregation happens in the database (``GROUP BY``); ordering is left to
        the caller so results stay deterministic across SQLite and PostgreSQL.
        """
        stmt = select(column, func.count()).group_by(column)
        return [(row[0], int(row[1])) for row in self.session.execute(stmt).all()]

    def add(self, entity: ModelT) -> ModelT:
        """Stage a new entity and flush so Python-side defaults are populated.

        The caller is responsible for committing (or rolling back) the session.
        """
        self.session.add(entity)
        self.session.flush()
        return entity

    def list_paginated(
        self,
        limit: int = 20,
        offset: int = 0,
        order_by: Sequence[Any] | None = None,
    ) -> tuple[list[ModelT], int]:
        """Return a page and total count with deterministic ordering.

        Subclasses may pass ``order_by`` (e.g. ``(Model.created_at, Model.id)``);
        otherwise the stable primary key is used so pagination never shuffles.
        """
        total = self.session.scalar(select(func.count()).select_from(self.model)) or 0
        stmt = select(self.model).order_by(*(order_by or (self.model.id,)))
        items = list(self.session.scalars(stmt.limit(limit).offset(offset)).all())
        return items, int(total)
