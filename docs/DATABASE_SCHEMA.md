# Database Schema

ProtSynth uses PostgreSQL in production/Docker and supports SQLite for lightweight local tests via SQLAlchemy 2.x and Alembic migrations.

All schema changes are **additive**. Existing columns are never removed or
renamed; new columns on existing tables are nullable (or carry a server default).

## Core Entities (initial schema `20261207_0001`)

1. **`proteins`** — Canonical protein targets (`accession`, `name`, `organism`, `sequence`, `sequence_length`, `gene_names`, `annotations`, `source`).
2. **`publications`** — Scientific publications (`external_id`, `title`, `authors`, `journal`, `publication_date`, `doi`, `abstract`, `source_url`).
3. **`constructs`** — Many-to-one with `proteins`, optional FK to `publications`. Captures truncations (`start_residue`, `end_residue`), `mutations`, `tags`, `expression_host`, `experimental_conditions`, and `reported_outcome`.
4. **`structures`** — Many-to-one with `proteins`, optional FK to `constructs`. Explicitly distinguishes `structure_type` (`experimental` vs `predicted`).
5. **`evidence`** — Claim-level records linked to any entity (`entity_type`, `entity_id`) and optional `publication_id`, with `extracted_claim`, `source_excerpt`, `confidence`, `verification_status`, and `provenance`.
6. **`residue_mappings`** — Deterministic residue-level mappings between `proteins`, `constructs`, and `structures`.
7. **`review_records`** — Human reviewer audit trail (`reviewer`, `review_status`, `review_notes`, `reviewed_at`).

## Evidence Engine Foundation (migration `20261211_0002`)

This migration introduces the shared evidence engine that later features
(pre-order construct check, antibody blind-spot check, claim check, replication
readiness, dossier expiry) build on. It does not implement those features.

### New tables

8. **`dossiers`** — `id`, `protein_id` (FK → `proteins`, `ON DELETE CASCADE`), `research_question`, `status`, `created_at`, `updated_at`.
9. **`dossier_evidence`** — Append-only link between a dossier and its evidence set: `id`, `dossier_id` (FK → `dossiers`), `evidence_id` (FK → `evidence`), `created_at`. **`UNIQUE(dossier_id, evidence_id)`** — duplicate links are rejected.
10. **`processing_runs`** — Auditable retrieval/extraction/synthesis attempts: `id`, `dossier_id` (nullable FK → `dossiers`), `run_type`, `status`, `retryable`, `retry_count`, `error_code`, `error_message`, `input_payload`, `output_payload`, `model_name`, `prompt_version`, `algorithm_version`, `latency_ms`, token usage (`prompt_tokens`, `completion_tokens`, `total_tokens`), `started_at`, `finished_at`, `created_at`.
11. **`findings`** — What the *system* concludes from an evidence set: `id`, `dossier_id` (FK → `dossiers`), `run_id` (nullable FK → `processing_runs`), `statement`, `revised_statement`, `finding_type`, `citations` (JSON list of `{evidence_id, quote}`), `support_status`, `review_status`, `uncertainties`, `created_at`. Generated findings always start `pending` / `unassessed`; `statement` is never overwritten.
12. **`source_snapshots`** — Append-only captures of an external source: `id`, `source_name`, `source_identifier`, `source_url`, `retrieved_at`, `content_hash`, `payload`, `publication_status`. A newer snapshot never overwrites an older one.

### Additive columns on existing tables (all nullable)

| Table | New columns |
| :--- | :--- |
| `proteins` | `sequence_checksum`, `retrieved_at` |
| `constructs` | `coordinate_system`, `reference_sequence_checksum`, `mapping_status`, `provenance` |
| `residue_mappings` | `source_coordinate_system`, `target_coordinate_system`, `chain_id`, `insertion_code`, `reference_sequence_checksum` |
| `structures` | `provenance` |

### Status vocabularies

Defined in `app/domain/enums.py` and intentionally kept separate (see
`docs/SCIENTIFIC_DATA_CONTRACTS.md`):

- `RunStatus`: `queued`, `running`, `completed`, `failed`
- `MappingStatus`: `verified`, `partial`, `unresolved`
- `SupportStatus`: `unassessed`, `supported`, `contradicted`, `insufficient`
- `ReviewStatus`: `pending`, `approved`, `rejected`, `revised`
- `CoordinateSystem`: `uniprot_canonical`, `construct_relative`, `pdb_author`, `pdb_label`
- `DossierStatus` (provisional): `open`, `closed`

The pre-existing `verification_status` vocabulary (`unverified`, `verified`,
`rejected`, `disputed`) is unchanged.
