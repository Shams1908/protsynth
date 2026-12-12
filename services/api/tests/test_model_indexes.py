"""Schema-level regression tests for Wave 4 index and uniqueness constraints."""

from __future__ import annotations

from sqlalchemy import inspect
from sqlalchemy.orm import Session


def _indexes(db_session: Session, table_name: str) -> dict[str, dict[str, object]]:
    inspector = inspect(db_session.get_bind())
    return {index["name"]: index for index in inspector.get_indexes(table_name)}


def test_batch_listing_created_at_index_exists(db_session: Session) -> None:
    indexes = _indexes(db_session, "batch_jobs")
    assert "ix_batch_jobs_created_at" in indexes
    assert indexes["ix_batch_jobs_created_at"]["column_names"] == ["created_at"]


def test_comparison_listing_created_at_index_exists(db_session: Session) -> None:
    indexes = _indexes(db_session, "sequence_comparisons")
    assert "ix_sequence_comparisons_created_at" in indexes
    assert indexes["ix_sequence_comparisons_created_at"]["column_names"] == ["created_at"]


def test_dossier_protein_question_unique_index_exists(db_session: Session) -> None:
    indexes = _indexes(db_session, "dossiers")
    assert "uq_dossiers_protein_question" in indexes
    assert bool(indexes["uq_dossiers_protein_question"]["unique"]) is True
    assert indexes["uq_dossiers_protein_question"]["column_names"] == [
        "protein_id",
        "research_question",
    ]