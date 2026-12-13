"""LIT-3B: structured experimental evidence, extraction runs, and paragraph-span sources.

Revision ID: 20261213_0007
Revises: 20261213_0006
Create Date: 2026-12-13 09:20:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261213_0007"
down_revision: str | None = "20261213_0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Supporting composite unique constraints for cross-version FKs
    with op.batch_alter_table("publication_full_text_versions") as batch_op:
        batch_op.create_unique_constraint("uq_pub_ft_versions_id_pub", ["id", "publication_id"])
        batch_op.create_unique_constraint(
            "uq_pub_ft_versions_id_pub_snap",
            ["id", "publication_id", "source_snapshot_id"],
        )

    with op.batch_alter_table("publication_paragraphs") as batch_op:
        batch_op.create_unique_constraint(
            "uq_pub_paragraphs_id_ver", ["id", "full_text_version_id"]
        )

    # 2. extraction_runs
    op.create_table(
        "extraction_runs",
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
        sa.Column("full_text_version_id", sa.String(length=36), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("extractor_type", sa.String(length=32), nullable=False),
        sa.Column("extractor_version", sa.String(length=64), nullable=False),
        sa.Column("model_name", sa.String(length=128), nullable=True),
        sa.Column("prompt_version", sa.String(length=64), nullable=True),
        sa.Column("selected_section_types", sa.JSON(), nullable=False),
        sa.Column("input_paragraph_count", sa.Integer(), nullable=False),
        sa.Column("claims_created", sa.Integer(), nullable=False),
        sa.Column("claims_reused", sa.Integer(), nullable=False),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed')",
            name="ck_extraction_runs_status",
        ),
        sa.CheckConstraint(
            "extractor_type IN ('deterministic_rule')",
            name="ck_extraction_runs_extractor_type",
        ),
        sa.UniqueConstraint(
            "id", "publication_id", "full_text_version_id", name="uq_extraction_runs_id_pub_ver"
        ),
        sa.ForeignKeyConstraint(
            ["full_text_version_id", "publication_id"],
            ["publication_full_text_versions.id", "publication_full_text_versions.publication_id"],
            name="fk_extraction_runs_ver_pub",
            ondelete="RESTRICT",
        ),
    )
    op.create_index("ix_extraction_runs_protein_id", "extraction_runs", ["protein_id"])
    op.create_index("ix_extraction_runs_publication_id", "extraction_runs", ["publication_id"])
    op.create_index(
        "ix_extraction_runs_full_text_version_id",
        "extraction_runs",
        ["full_text_version_id"],
    )
    op.create_index("ix_extraction_runs_status", "extraction_runs", ["status"])
    op.create_index(
        "ix_extraction_runs_protein_created",
        "extraction_runs",
        ["protein_id", "created_at"],
    )

    # 3. Additive columns & constraints on evidence (preserves legacy rows)
    with op.batch_alter_table("evidence") as batch_op:
        batch_op.add_column(sa.Column("extraction_run_id", sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column("claim_category", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("structured_payload", sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column("corrected_payload", sa.JSON(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "assertion_mode",
                sa.String(length=16),
                nullable=False,
                server_default="explicit",
            )
        )
        batch_op.add_column(sa.Column("claim_fingerprint", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("version", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_evidence_extraction_run_id",
            "extraction_runs",
            ["extraction_run_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_check_constraint(
            "ck_evidence_claim_category",
            "claim_category IS NULL OR claim_category IN "
            "('construct', 'mutation', 'expression_host', 'experimental_condition', 'other')",
        )
        batch_op.create_check_constraint(
            "ck_evidence_assertion_mode",
            "assertion_mode IN ('explicit', 'inferred')",
        )
        batch_op.create_index("ix_evidence_extraction_run_id", ["extraction_run_id"])
        batch_op.create_index("ix_evidence_claim_category", ["claim_category"])
        batch_op.create_index("ix_evidence_assertion_mode", ["assertion_mode"])
        batch_op.create_index("ix_evidence_claim_fingerprint", ["claim_fingerprint"])

    op.create_index(
        "uq_evidence_entity_fingerprint",
        "evidence",
        ["entity_type", "entity_id", "claim_fingerprint"],
        unique=True,
        sqlite_where=sa.text("claim_fingerprint IS NOT NULL"),
        postgresql_where=sa.text("claim_fingerprint IS NOT NULL"),
    )

    # 4. evidence_sources (composite FKs enforce paragraph/version & publication/snapshot/version)
    op.create_table(
        "evidence_sources",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "evidence_id",
            sa.String(length=36),
            sa.ForeignKey("evidence.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("extraction_run_id", sa.String(length=36), nullable=True),
        sa.Column("publication_id", sa.String(length=36), nullable=False),
        sa.Column("full_text_version_id", sa.String(length=36), nullable=False),
        sa.Column("paragraph_id", sa.String(length=36), nullable=False),
        sa.Column("source_snapshot_id", sa.String(length=36), nullable=False),
        sa.Column("quote_text", sa.Text(), nullable=False),
        sa.Column("quote_char_start", sa.Integer(), nullable=False),
        sa.Column("quote_char_end", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("length(trim(quote_text)) > 0", name="ck_ev_sources_quote_nonempty"),
        sa.CheckConstraint("quote_char_start >= 0", name="ck_ev_sources_start_nonneg"),
        sa.CheckConstraint("quote_char_end > quote_char_start", name="ck_ev_sources_end_gt_start"),
        sa.UniqueConstraint(
            "evidence_id",
            "full_text_version_id",
            "paragraph_id",
            "quote_char_start",
            "quote_char_end",
            name="uq_ev_sources_span",
        ),
        sa.ForeignKeyConstraint(
            ["paragraph_id", "full_text_version_id"],
            ["publication_paragraphs.id", "publication_paragraphs.full_text_version_id"],
            name="fk_ev_sources_para_same_ver",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["full_text_version_id", "publication_id", "source_snapshot_id"],
            [
                "publication_full_text_versions.id",
                "publication_full_text_versions.publication_id",
                "publication_full_text_versions.source_snapshot_id",
            ],
            name="fk_ev_sources_ver_pub_snap",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["extraction_run_id", "publication_id", "full_text_version_id"],
            [
                "extraction_runs.id",
                "extraction_runs.publication_id",
                "extraction_runs.full_text_version_id",
            ],
            name="fk_ev_sources_run_pub_ver",
            ondelete="RESTRICT",
        ),
    )
    op.create_index("ix_ev_sources_evidence_id", "evidence_sources", ["evidence_id"])
    op.create_index(
        "ix_evidence_sources_extraction_run_id", "evidence_sources", ["extraction_run_id"]
    )
    op.create_index("ix_evidence_sources_publication_id", "evidence_sources", ["publication_id"])
    op.create_index(
        "ix_evidence_sources_full_text_version_id",
        "evidence_sources",
        ["full_text_version_id"],
    )
    op.create_index("ix_evidence_sources_paragraph_id", "evidence_sources", ["paragraph_id"])
    op.create_index(
        "ix_evidence_sources_source_snapshot_id",
        "evidence_sources",
        ["source_snapshot_id"],
    )


def downgrade() -> None:
    op.drop_table("evidence_sources")
    op.drop_index("uq_evidence_entity_fingerprint", table_name="evidence")

    with op.batch_alter_table("evidence") as batch_op:
        batch_op.drop_index("ix_evidence_claim_fingerprint")
        batch_op.drop_index("ix_evidence_assertion_mode")
        batch_op.drop_index("ix_evidence_claim_category")
        batch_op.drop_index("ix_evidence_extraction_run_id")
        batch_op.drop_constraint("ck_evidence_assertion_mode", type_="check")
        batch_op.drop_constraint("ck_evidence_claim_category", type_="check")
        batch_op.drop_constraint("fk_evidence_extraction_run_id", type_="foreignkey")
        batch_op.drop_column("created_at")
        batch_op.drop_column("version")
        batch_op.drop_column("claim_fingerprint")
        batch_op.drop_column("assertion_mode")
        batch_op.drop_column("corrected_payload")
        batch_op.drop_column("structured_payload")
        batch_op.drop_column("claim_category")
        batch_op.drop_column("extraction_run_id")

    op.drop_table("extraction_runs")

    with op.batch_alter_table("publication_paragraphs") as batch_op:
        batch_op.drop_constraint("uq_pub_paragraphs_id_ver", type_="unique")

    with op.batch_alter_table("publication_full_text_versions") as batch_op:
        batch_op.drop_constraint("uq_pub_ft_versions_id_pub_snap", type_="unique")
        batch_op.drop_constraint("uq_pub_ft_versions_id_pub", type_="unique")
