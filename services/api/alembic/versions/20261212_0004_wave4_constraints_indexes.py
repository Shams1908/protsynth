"""Wave 4 corrections: dossier uniqueness and chronological listing indexes.

Revision ID: 20261212_0004
Revises: 20261212_0003
Create Date: 2026-12-12 12:00:00

Additive migration:

* A partial unique index on ``dossiers (protein_id, research_question)`` so a
  concurrent synthesis cannot create duplicate dossiers for the same
  protein-scoped research question. The predicate keeps the guarantee scoped to
  protein-bound dossiers.
* Dedicated ``created_at`` indexes for the newest-first batch and comparison
  listings.

Existing duplicate dossier rows are detected first. If duplicates exist the
migration aborts without modifying any data rather than deleting or merging
scientific records. Upgrade and downgrade are reversible and touch only the
objects added here.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261212_0004"
down_revision: str | None = "20261212_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    duplicates = bind.execute(
        sa.text(
            "SELECT protein_id, research_question, COUNT(*) AS duplicate_count "
            "FROM dossiers WHERE protein_id IS NOT NULL "
            "GROUP BY protein_id, research_question HAVING COUNT(*) > 1"
        )
    ).fetchall()
    if duplicates:
        raise RuntimeError(
            "Cannot add the unique dossier constraint: "
            f"{len(duplicates)} duplicate (protein_id, research_question) group(s) "
            "already exist. Resolve them manually before upgrading. "
            "This migration aborted without deleting or merging any dossier."
        )

    op.create_index(
        "uq_dossiers_protein_question",
        "dossiers",
        ["protein_id", "research_question"],
        unique=True,
        sqlite_where=sa.text("protein_id IS NOT NULL"),
        postgresql_where=sa.text("protein_id IS NOT NULL"),
    )

    op.create_index("ix_batch_jobs_created_at", "batch_jobs", ["created_at"])
    op.create_index(
        "ix_sequence_comparisons_created_at",
        "sequence_comparisons",
        ["created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_sequence_comparisons_created_at", table_name="sequence_comparisons"
    )
    op.drop_index("ix_batch_jobs_created_at", table_name="batch_jobs")
    op.drop_index("uq_dossiers_protein_question", table_name="dossiers")