"""Evidence engine foundation: dossiers, runs, findings, snapshots, coordinates.

Revision ID: 20261211_0002
Revises: 20261207_0001
Create Date: 2026-12-11 00:00:00

Additive migration. It introduces the shared evidence engine used by later
features (construct check, antibody blind-spot, claim check, replication
readiness, dossier expiry) without changing or removing any existing column.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261211_0002"
down_revision: str | None = "20261207_0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # --- Additive columns on existing tables (all nullable) ---
    with op.batch_alter_table("proteins") as batch_op:
        batch_op.add_column(sa.Column("sequence_checksum", sa.String(length=128), nullable=True))
        batch_op.add_column(sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=True))

    with op.batch_alter_table("constructs") as batch_op:
        batch_op.add_column(sa.Column("coordinate_system", sa.String(length=32), nullable=True))
        batch_op.add_column(
            sa.Column("reference_sequence_checksum", sa.String(length=128), nullable=True)
        )
        batch_op.add_column(sa.Column("mapping_status", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("provenance", sa.JSON(), nullable=True))

    with op.batch_alter_table("residue_mappings") as batch_op:
        batch_op.add_column(
            sa.Column("source_coordinate_system", sa.String(length=32), nullable=True)
        )
        batch_op.add_column(
            sa.Column("target_coordinate_system", sa.String(length=32), nullable=True)
        )
        batch_op.add_column(sa.Column("chain_id", sa.String(length=16), nullable=True))
        batch_op.add_column(sa.Column("insertion_code", sa.String(length=8), nullable=True))
        batch_op.add_column(
            sa.Column("reference_sequence_checksum", sa.String(length=128), nullable=True)
        )

    with op.batch_alter_table("structures") as batch_op:
        batch_op.add_column(sa.Column("provenance", sa.JSON(), nullable=True))

    # --- New tables ---
    op.create_table(
        "dossiers",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "protein_id",
            sa.String(length=36),
            sa.ForeignKey("proteins.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("research_question", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_dossiers_protein_id", "dossiers", ["protein_id"], unique=False)

    op.create_table(
        "dossier_evidence",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "dossier_id",
            sa.String(length=36),
            sa.ForeignKey("dossiers.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "evidence_id",
            sa.String(length=36),
            sa.ForeignKey("evidence.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("dossier_id", "evidence_id", name="uq_dossier_evidence"),
    )
    op.create_index("ix_dossier_evidence_dossier_id", "dossier_evidence", ["dossier_id"])
    op.create_index("ix_dossier_evidence_evidence_id", "dossier_evidence", ["evidence_id"])

    op.create_table(
        "processing_runs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "dossier_id",
            sa.String(length=36),
            sa.ForeignKey("dossiers.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("run_type", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("retryable", sa.Boolean(), nullable=False),
        sa.Column("retry_count", sa.Integer(), nullable=False),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("input_payload", sa.JSON(), nullable=True),
        sa.Column("output_payload", sa.JSON(), nullable=True),
        sa.Column("model_name", sa.String(length=128), nullable=True),
        sa.Column("prompt_version", sa.String(length=64), nullable=True),
        sa.Column("algorithm_version", sa.String(length=64), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
        sa.Column("prompt_tokens", sa.Integer(), nullable=True),
        sa.Column("completion_tokens", sa.Integer(), nullable=True),
        sa.Column("total_tokens", sa.Integer(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_processing_runs_dossier_id", "processing_runs", ["dossier_id"])

    op.create_table(
        "findings",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "dossier_id",
            sa.String(length=36),
            sa.ForeignKey("dossiers.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "run_id",
            sa.String(length=36),
            sa.ForeignKey("processing_runs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("statement", sa.Text(), nullable=False),
        sa.Column("revised_statement", sa.Text(), nullable=True),
        sa.Column("finding_type", sa.String(length=64), nullable=False),
        sa.Column("citations", sa.JSON(), nullable=False),
        sa.Column("support_status", sa.String(length=32), nullable=False),
        sa.Column("review_status", sa.String(length=32), nullable=False),
        sa.Column("uncertainties", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_findings_dossier_id", "findings", ["dossier_id"])
    op.create_index("ix_findings_run_id", "findings", ["run_id"])
    op.create_index("ix_findings_review_status", "findings", ["review_status"])

    op.create_table(
        "source_snapshots",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("source_name", sa.String(length=64), nullable=False),
        sa.Column("source_identifier", sa.String(length=255), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("content_hash", sa.String(length=128), nullable=True),
        sa.Column("payload", sa.JSON(), nullable=True),
        sa.Column("publication_status", sa.String(length=64), nullable=True),
    )
    op.create_index("ix_source_snapshots_source_name", "source_snapshots", ["source_name"])
    op.create_index(
        "ix_source_snapshots_source_identifier", "source_snapshots", ["source_identifier"]
    )
    op.create_index(
        "ix_source_snapshots_source_lookup",
        "source_snapshots",
        ["source_name", "source_identifier", "retrieved_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_source_snapshots_source_lookup", table_name="source_snapshots")
    op.drop_index("ix_source_snapshots_source_identifier", table_name="source_snapshots")
    op.drop_index("ix_source_snapshots_source_name", table_name="source_snapshots")
    op.drop_table("source_snapshots")

    op.drop_index("ix_findings_review_status", table_name="findings")
    op.drop_index("ix_findings_run_id", table_name="findings")
    op.drop_index("ix_findings_dossier_id", table_name="findings")
    op.drop_table("findings")

    op.drop_index("ix_processing_runs_dossier_id", table_name="processing_runs")
    op.drop_table("processing_runs")

    op.drop_index("ix_dossier_evidence_evidence_id", table_name="dossier_evidence")
    op.drop_index("ix_dossier_evidence_dossier_id", table_name="dossier_evidence")
    op.drop_table("dossier_evidence")

    op.drop_index("ix_dossiers_protein_id", table_name="dossiers")
    op.drop_table("dossiers")

    with op.batch_alter_table("structures") as batch_op:
        batch_op.drop_column("provenance")

    with op.batch_alter_table("residue_mappings") as batch_op:
        batch_op.drop_column("reference_sequence_checksum")
        batch_op.drop_column("insertion_code")
        batch_op.drop_column("chain_id")
        batch_op.drop_column("target_coordinate_system")
        batch_op.drop_column("source_coordinate_system")

    with op.batch_alter_table("constructs") as batch_op:
        batch_op.drop_column("provenance")
        batch_op.drop_column("mapping_status")
        batch_op.drop_column("reference_sequence_checksum")
        batch_op.drop_column("coordinate_system")

    with op.batch_alter_table("proteins") as batch_op:
        batch_op.drop_column("retrieved_at")
        batch_op.drop_column("sequence_checksum")
