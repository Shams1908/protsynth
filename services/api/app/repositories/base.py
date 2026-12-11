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
