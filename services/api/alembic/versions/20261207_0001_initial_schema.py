"""Initial ProtSynth domain schema.

Revision ID: 20261207_0001
Revises:
Create Date: 2026-12-07 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261207_0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "proteins",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("accession", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("organism", sa.String(length=255), nullable=True),
        sa.Column("sequence", sa.Text(), nullable=True),
        sa.Column("sequence_length", sa.Integer(), nullable=True),
        sa.Column("gene_names", sa.JSON(), nullable=False),
        sa.Column("annotations", sa.JSON(), nullable=False),
        sa.Column("source", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_proteins_accession", "proteins", ["accession"], unique=True)
    op.create_index("ix_proteins_name", "proteins", ["name"], unique=False)
    op.create_index("ix_proteins_organism", "proteins", ["organism"], unique=False)

    op.create_table(
        "publications",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("external_id", sa.String(length=128), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("authors", sa.JSON(), nullable=False),
        sa.Column("journal", sa.String(length=255), nullable=True),
        sa.Column("publication_date", sa.Date(), nullable=True),
        sa.Column("doi", sa.String(length=128), nullable=True),
        sa.Column("abstract", sa.Text(), nullable=True),
        sa.Column("source_url", sa.Text(), nullable=True),
    )
    op.create_index("ix_publications_external_id", "publications", ["external_id"], unique=True)
    op.create_index("ix_publications_doi", "publications", ["doi"], unique=False)

    op.create_table(
        "constructs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "protein_id",
            sa.String(length=36),
            sa.ForeignKey("proteins.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("construct_name", sa.String(length=255), nullable=False),
        sa.Column("sequence", sa.Text(), nullable=True),
        sa.Column("start_residue", sa.Integer(), nullable=True),
        sa.Column("end_residue", sa.Integer(), nullable=True),
        sa.Column("mutations", sa.JSON(), nullable=False),
        sa.Column("tags", sa.JSON(), nullable=False),
        sa.Column("expression_host", sa.String(length=128), nullable=True),
        sa.Column("experimental_conditions", sa.JSON(), nullable=False),
        sa.Column("reported_outcome", sa.Text(), nullable=True),
        sa.Column(
            "source_publication_id",
            sa.String(length=36),
            sa.ForeignKey("publications.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_constructs_protein_id", "constructs", ["protein_id"], unique=False)
    op.create_index("ix_constructs_construct_name", "constructs", ["construct_name"], unique=False)
    op.create_index(
        "ix_constructs_expression_host", "constructs", ["expression_host"], unique=False
    )
    op.create_index(
        "ix_constructs_source_publication_id", "constructs", ["source_publication_id"], unique=False
    )

    op.create_table(
        "structures",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "protein_id",
            sa.String(length=36),
            sa.ForeignKey("proteins.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "construct_id",
            sa.String(length=36),
            sa.ForeignKey("constructs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("pdb_id", sa.String(length=32), nullable=True),
        sa.Column("structure_type", sa.String(length=32), nullable=False),
        sa.Column("experimental_method", sa.String(length=128), nullable=True),
        sa.Column("resolution", sa.Float(), nullable=True),
        sa.Column("source", sa.String(length=64), nullable=False),
        sa.Column("chain_id", sa.String(length=16), nullable=True),
        sa.Column("sequence_coverage", sa.Float(), nullable=True),
        sa.Column("structure_url", sa.Text(), nullable=True),
    )
    op.create_index("ix_structures_protein_id", "structures", ["protein_id"], unique=False)
    op.create_index("ix_structures_construct_id", "structures", ["construct_id"], unique=False)
    op.create_index("ix_structures_pdb_id", "structures", ["pdb_id"], unique=False)
    op.create_index("ix_structures_structure_type", "structures", ["structure_type"], unique=False)

    op.create_table(
        "evidence",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("entity_type", sa.String(length=64), nullable=False),
        sa.Column("entity_id", sa.String(length=36), nullable=False),
        sa.Column(
            "publication_id",
            sa.String(length=36),
            sa.ForeignKey("publications.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("evidence_type", sa.String(length=64), nullable=False),
        sa.Column("extracted_claim", sa.Text(), nullable=False),
        sa.Column("source_excerpt", sa.Text(), nullable=True),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("verification_status", sa.String(length=32), nullable=False),
        sa.Column("provenance", sa.JSON(), nullable=False),
    )
    op.create_index("ix_evidence_entity", "evidence", ["entity_type", "entity_id"], unique=False)
    op.create_index("ix_evidence_publication_id", "evidence", ["publication_id"], unique=False)
    op.create_index("ix_evidence_evidence_type", "evidence", ["evidence_type"], unique=False)
    op.create_index(
        "ix_evidence_verification_status", "evidence", ["verification_status"], unique=False
    )

    op.create_table(
        "residue_mappings",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "protein_id",
            sa.String(length=36),
            sa.ForeignKey("proteins.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "construct_id",
            sa.String(length=36),
            sa.ForeignKey("constructs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "structure_id",
            sa.String(length=36),
            sa.ForeignKey("structures.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("source_residue", sa.Integer(), nullable=False),
        sa.Column("target_residue", sa.Integer(), nullable=False),
        sa.Column("mapping_method", sa.String(length=64), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("verification_status", sa.String(length=32), nullable=False),
    )
    op.create_index(
        "ix_residue_mappings_protein_id", "residue_mappings", ["protein_id"], unique=False
    )
    op.create_index(
        "ix_residue_mappings_construct_id", "residue_mappings", ["construct_id"], unique=False
    )
    op.create_index(
        "ix_residue_mappings_structure_id", "residue_mappings", ["structure_id"], unique=False
    )
    op.create_index(
        "ix_residue_mappings_verification_status",
        "residue_mappings",
        ["verification_status"],
        unique=False,
    )

    op.create_table(
        "review_records",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("entity_type", sa.String(length=64), nullable=False),
        sa.Column("entity_id", sa.String(length=36), nullable=False),
        sa.Column("reviewer", sa.String(length=128), nullable=False),
        sa.Column("review_status", sa.String(length=32), nullable=False),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_review_records_entity", "review_records", ["entity_type", "entity_id"], unique=False
    )
    op.create_index("ix_review_records_reviewer", "review_records", ["reviewer"], unique=False)
    op.create_index(
        "ix_review_records_review_status", "review_records", ["review_status"], unique=False
    )


def downgrade() -> None:
    op.drop_table("review_records")
    op.drop_table("residue_mappings")
    op.drop_table("evidence")
    op.drop_table("structures")
    op.drop_table("constructs")
    op.drop_table("publications")
    op.drop_table("proteins")
