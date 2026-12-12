"""LIT-1: protein_publications association table for candidate literature discovery.

Revision ID: 20261213_0005
Revises: 20261212_0004
Create Date: 2026-12-13 02:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261213_0005"
down_revision: str | None = "20261212_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "protein_publications",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "protein_id",
            sa.String(length=36),
            sa.ForeignKey("proteins.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "publication_id",
            sa.String(length=36),
            sa.ForeignKey("publications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_name", sa.String(length=64), nullable=False),
        sa.Column("query_text", sa.Text(), nullable=False),
        sa.Column(
            "source_snapshot_id",
            sa.String(length=36),
            sa.ForeignKey("source_snapshots.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("protein_id", "publication_id", name="uq_protein_publications_pair"),
    )
    op.create_index(
        "ix_protein_publications_protein_id", "protein_publications", ["protein_id"], unique=False
    )
    op.create_index(
        "ix_protein_publications_publication_id",
        "protein_publications",
        ["publication_id"],
        unique=False,
    )
    op.create_index(
        "ix_protein_publications_source_name",
        "protein_publications",
        ["source_name"],
        unique=False,
    )
    op.create_index(
        "ix_protein_publications_source_snapshot_id",
        "protein_publications",
        ["source_snapshot_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_protein_publications_source_snapshot_id", table_name="protein_publications")
    op.drop_index("ix_protein_publications_source_name", table_name="protein_publications")
    op.drop_index("ix_protein_publications_publication_id", table_name="protein_publications")
    op.drop_index("ix_protein_publications_protein_id", table_name="protein_publications")
    op.drop_table("protein_publications")
