# Database Schema

ProtSynth uses PostgreSQL in production/Docker and supports SQLite for lightweight local tests via SQLAlchemy 2.x and Alembic migrations.

## Core Entities

1. **`proteins`** — Canonical protein targets (`accession`, `name`, `organism`, `sequence`, `sequence_length`, `gene_names`, `annotations`, `source`).
2. **`publications`** — Scientific publications (`external_id`, `title`, `authors`, `journal`, `publication_date`, `doi`, `abstract`, `source_url`).
3. **`constructs`** — Many-to-one with `proteins`, optional FK to `publications`. Captures truncations (`start_residue`, `end_residue`), `mutations`, `tags`, `expression_host`, `experimental_conditions`, and `reported_outcome`.
4. **`structures`** — Many-to-one with `proteins`, optional FK to `constructs`. Explicitly distinguishes `structure_type` (`experimental` vs `predicted`).
5. **`evidence`** — Claim-level records linked to any entity (`entity_type`, `entity_id`) and optional `publication_id`, with `extracted_claim`, `source_excerpt`, `confidence`, `verification_status`, and `provenance`.
6. **`residue_mappings`** — Deterministic residue-level mappings between `proteins`, `constructs`, and `structures`.
7. **`review_records`** — Human reviewer audit trail (`reviewer`, `review_status`, `review_notes`, `reviewed_at`).
