"""SQLAlchemy declarative base and shared column conventions."""

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Declarative base for all ProtSynth ORM models."""
