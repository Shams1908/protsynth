"""Final core features: sequence comparisons, human review, batch processing.

Revision ID: 20261212_0003
Revises: 20261211_0002
Create Date: 2026-12-12 00:00:00

Additive migration. Introduces reproducible sequence-comparison records,
batch-job orchestration tables, and the small review/optimistic-locking columns
needed by the researcher-in-the-loop workflow. No existing column is removed or
renamed.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261212_0003"
down_revision: str | None = "20261211_0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # --- Additive columns on existing tables ---
    with op.batch_alter_table("findings") as batch_op:
        batch_op.add_column(
            sa.Column("version", sa.Integer(), nullable=False, server_default="0")
        )

    with op.batch_alter_table("review_records") as batch_op:
        batch_op.add_column(sa.Column("previous_status", sa.String(length=32), nullable=True))
        batch_op.add_column(
            sa.Column(
                "record_type", sa.String(length=16), nullable=False, server_default="decision"
            )
        )

    # --- Sequence comparisons ---
    op.create_table(
        "sequence_comparisons",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "query_protein_id",
            sa.String(length=36),
            sa.ForeignKey("proteins.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "target_protein_id",
            sa.String(length=36),
            sa.ForeignKey("proteins.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("query_sequence_checksum", sa.String(length=128), nullable=True),
        sa.Column("target_sequence_checksum", sa.String(length=128), nullable=True),
        sa.Column("query_length", sa.Integer(), nullable=False),
        sa.Column("target_length", sa.Integer(), nullable=False),
        sa.Column("query_coordinate_system", sa.String(length=32), nullable=True),
        sa.Column("target_coordinate_system", sa.String(length=32), nullable=True),
        sa.Column("algorithm", sa.String(length=64), nullable=False),
        sa.Column("algorithm_version", sa.String(length=64), nullable=True),
        sa.Column("alignment_config", sa.JSON(), nullable=False),
        sa.Column("result_payload", sa.JSON(), nullable=False),
        sa.Column("provenance", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_sequence_comparisons_query_protein_id",
        "sequence_comparisons",
        ["query_protein_id"],
    )
    op.create_index(
        "ix_sequence_comparisons_target_protein_id",
        "sequence_comparisons",
        ["target_protein_id"],
    )

    # --- Batch processing ---
    op.create_table(
        "batch_jobs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("job_type", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("total_items", sa.Integer(), nullable=False),
        sa.Column("completed_items", sa.Integer(), nullable=False),
        sa.Column("failed_items", sa.Integer(), nullable=False),
        sa.Column("skipped_items", sa.Integer(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("submitted_by", sa.String(length=128), nullable=True),
        sa.Column("cancel_requested", sa.Boolean(), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_batch_jobs_status", "batch_jobs", ["status"])
    op.create_index(
        "ix_batch_jobs_idempotency_key", "batch_jobs", ["idempotency_key"], unique=True
    )

    op.create_table(
        "batch_job_items",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "batch_id",
            sa.String(length=36),
            sa.ForeignKey("batch_jobs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("sequence_index", sa.Integer(), nullable=False),
        sa.Column("item_key", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("retryable", sa.Boolean(), nullable=False),
        sa.Column("input_payload", sa.JSON(), nullable=True),
        sa.Column("result_payload", sa.JSON(), nullable=True),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("batch_id", "item_key", name="uq_batch_item_key"),
    )
    op.create_index("ix_batch_job_items_batch_id", "batch_job_items", ["batch_id"])
    op.create_index("ix_batch_job_items_status", "batch_job_items", ["status"])


def downgrade() -> None:
    op.drop_index("ix_batch_job_items_status", table_name="batch_job_items")
    op.drop_index("ix_batch_job_items_batch_id", table_name="batch_job_items")
    op.drop_table("batch_job_items")

    op.drop_index("ix_batch_jobs_idempotency_key", table_name="batch_jobs")
    op.drop_index("ix_batch_jobs_status", table_name="batch_jobs")
    op.drop_table("batch_jobs")

    op.drop_index(
        "ix_sequence_comparisons_target_protein_id", table_name="sequence_comparisons"
    )
    op.drop_index(
        "ix_sequence_comparisons_query_protein_id", table_name="sequence_comparisons"
    )
    op.drop_table("sequence_comparisons")

    with op.batch_alter_table("review_records") as batch_op:
        batch_op.drop_column("record_type")
        batch_op.drop_column("previous_status")

    with op.batch_alter_table("findings") as batch_op:
        batch_op.drop_column("version")