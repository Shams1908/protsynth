"""LIT-2: relevance assessment, immutable full-text versions, sections, paragraphs & attempts.

Revision ID: 20261213_0006
Revises: 20261213_0005
Create Date: 2026-12-13 08:40:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261213_0006"
down_revision: str | None = "20261213_0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Additive columns on publications
    with op.batch_alter_table("publications") as batch_op:
        batch_op.add_column(sa.Column("pmcid", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("is_open_access", sa.Boolean(), nullable=True))
        batch_op.add_column(sa.Column("in_epmc", sa.Boolean(), nullable=True))
        batch_op.add_column(
            sa.Column("keywords", sa.JSON(), nullable=False, server_default=sa.text("'[]'"))
        )
        batch_op.create_index("ix_publications_pmcid", ["pmcid"], unique=False)

    # 2. Additive relevance & staleness columns on protein_publications
    with op.batch_alter_table("protein_publications") as batch_op:
        batch_op.add_column(
            sa.Column(
                "relevance_tier",
                sa.String(length=16),
                nullable=False,
                server_default="unassessed",
            )
        )
        batch_op.add_column(sa.Column("relevance_score", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("relevance_signals", sa.JSON(), nullable=True))
        batch_op.add_column(
            sa.Column("relevance_rule_version", sa.String(length=32), nullable=True)
        )
        batch_op.add_column(
            sa.Column("protein_metadata_hash", sa.String(length=64), nullable=True)
        )
        batch_op.add_column(
            sa.Column("publication_metadata_hash", sa.String(length=64), nullable=True)
        )
        batch_op.add_column(
            sa.Column("relevance_assessed_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_index(
            "ix_protein_publications_relevance_tier", ["relevance_tier"], unique=False
        )

    # 3. publication_full_text_versions (immutable parsed versions)
    op.create_table(
        "publication_full_text_versions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "publication_id",
            sa.String(length=36),
            sa.ForeignKey("publications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column(
            "source_snapshot_id",
            sa.String(length=36),
            sa.ForeignKey("source_snapshots.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("pmcid", sa.String(length=32), nullable=False),
        sa.Column("source_name", sa.String(length=64), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("parser_version", sa.String(length=32), nullable=False),
        sa.Column("license_url", sa.Text(), nullable=True),
        sa.Column("license_text", sa.Text(), nullable=True),
        sa.Column("copyright_statement", sa.Text(), nullable=True),
        sa.Column("tables", sa.JSON(), nullable=False),
        sa.Column("figures", sa.JSON(), nullable=False),
        sa.Column("references", sa.JSON(), nullable=False),
        sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("publication_id", "version_number", name="uq_pub_ft_versions_pub_ver"),
        sa.UniqueConstraint(
            "publication_id", "source_snapshot_id", name="uq_pub_ft_versions_pub_snap"
        ),
    )
    op.create_index(
        "ix_publication_full_text_versions_publication_id",
        "publication_full_text_versions",
        ["publication_id"],
        unique=False,
    )
    op.create_index(
        "ix_publication_full_text_versions_source_snapshot_id",
        "publication_full_text_versions",
        ["source_snapshot_id"],
        unique=False,
    )
    op.create_index(
        "ix_pub_ft_versions_pub_ver",
        "publication_full_text_versions",
        ["publication_id", "version_number"],
        unique=False,
    )

    # 4. publication_sections (normalized section nodes; composite FK enforces same version)
    op.create_table(
        "publication_sections",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "full_text_version_id",
            sa.String(length=36),
            sa.ForeignKey("publication_full_text_versions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("parent_section_id", sa.String(length=36), nullable=True),
        sa.Column("section_index", sa.Integer(), nullable=False),
        sa.Column("section_path", sa.String(length=64), nullable=False),
        sa.Column("heading", sa.Text(), nullable=True),
        sa.Column("section_type", sa.String(length=64), nullable=False),
        sa.UniqueConstraint("id", "full_text_version_id", name="uq_pub_sections_id_ver"),
        sa.UniqueConstraint(
            "full_text_version_id", "section_index", name="uq_pub_sections_ver_idx"
        ),
        sa.UniqueConstraint(
            "full_text_version_id", "section_path", name="uq_pub_sections_ver_path"
        ),
        sa.ForeignKeyConstraint(
            ["parent_section_id", "full_text_version_id"],
            ["publication_sections.id", "publication_sections.full_text_version_id"],
            name="fk_pub_sections_parent_same_ver",
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_publication_sections_full_text_version_id",
        "publication_sections",
        ["full_text_version_id"],
        unique=False,
    )
    op.create_index(
        "ix_publication_sections_parent_section_id",
        "publication_sections",
        ["parent_section_id"],
        unique=False,
    )
    op.create_index(
        "ix_publication_sections_section_type",
        "publication_sections",
        ["section_type"],
        unique=False,
    )
    op.create_index(
        "ix_pub_sections_ver_type",
        "publication_sections",
        ["full_text_version_id", "section_type"],
        unique=False,
    )

    # 5. publication_paragraphs (ordered paragraphs; composite FK enforces same version & section)
    op.create_table(
        "publication_paragraphs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "full_text_version_id",
            sa.String(length=36),
            sa.ForeignKey("publication_full_text_versions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("section_id", sa.String(length=36), nullable=False),
        sa.Column("section_paragraph_index", sa.Integer(), nullable=False),
        sa.Column("document_paragraph_index", sa.Integer(), nullable=False),
        sa.Column("paragraph_key", sa.String(length=64), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("char_start", sa.Integer(), nullable=False),
        sa.Column("char_end", sa.Integer(), nullable=False),
        sa.Column("xref_rids", sa.JSON(), nullable=False),
        sa.UniqueConstraint(
            "full_text_version_id", "paragraph_key", name="uq_pub_paragraphs_ver_key"
        ),
        sa.UniqueConstraint(
            "full_text_version_id", "document_paragraph_index", name="uq_pub_paragraphs_ver_doc_idx"
        ),
        sa.ForeignKeyConstraint(
            ["section_id", "full_text_version_id"],
            ["publication_sections.id", "publication_sections.full_text_version_id"],
            name="fk_pub_paragraphs_section_same_ver",
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_publication_paragraphs_full_text_version_id",
        "publication_paragraphs",
        ["full_text_version_id"],
        unique=False,
    )
    op.create_index(
        "ix_publication_paragraphs_section_id",
        "publication_paragraphs",
        ["section_id"],
        unique=False,
    )
    op.create_index(
        "ix_pub_paragraphs_section_order",
        "publication_paragraphs",
        ["section_id", "section_paragraph_index"],
        unique=False,
    )

    # 6. full_text_retrieval_attempts (auditable outcomes separate from versions)
    op.create_table(
        "full_text_retrieval_attempts",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "publication_id",
            sa.String(length=36),
            sa.ForeignKey("publications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("pmcid", sa.String(length=32), nullable=True),
        sa.Column("source_name", sa.String(length=64), nullable=False),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column("is_permanent", sa.Boolean(), nullable=False),
        sa.Column(
            "source_snapshot_id",
            sa.String(length=36),
            sa.ForeignKey("source_snapshots.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "full_text_version_id",
            sa.String(length=36),
            sa.ForeignKey("publication_full_text_versions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("attempted_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_full_text_retrieval_attempts_publication_id",
        "full_text_retrieval_attempts",
        ["publication_id"],
        unique=False,
    )
    op.create_index(
        "ix_full_text_retrieval_attempts_outcome",
        "full_text_retrieval_attempts",
        ["outcome"],
        unique=False,
    )
    op.create_index(
        "ix_full_text_retrieval_attempts_source_snapshot_id",
        "full_text_retrieval_attempts",
        ["source_snapshot_id"],
        unique=False,
    )
    op.create_index(
        "ix_full_text_retrieval_attempts_full_text_version_id",
        "full_text_retrieval_attempts",
        ["full_text_version_id"],
        unique=False,
    )
    op.create_index(
        "ix_ft_attempts_pub_time",
        "full_text_retrieval_attempts",
        ["publication_id", "attempted_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_table("full_text_retrieval_attempts")
    op.drop_table("publication_paragraphs")
    op.drop_table("publication_sections")
    op.drop_table("publication_full_text_versions")

    with op.batch_alter_table("protein_publications") as batch_op:
        batch_op.drop_index("ix_protein_publications_relevance_tier")
        batch_op.drop_column("relevance_assessed_at")
        batch_op.drop_column("publication_metadata_hash")
        batch_op.drop_column("protein_metadata_hash")
        batch_op.drop_column("relevance_rule_version")
        batch_op.drop_column("relevance_signals")
        batch_op.drop_column("relevance_score")
        batch_op.drop_column("relevance_tier")

    with op.batch_alter_table("publications") as batch_op:
        batch_op.drop_index("ix_publications_pmcid")
        batch_op.drop_column("keywords")
        batch_op.drop_column("in_epmc")
        batch_op.drop_column("is_open_access")
        batch_op.drop_column("pmcid")
