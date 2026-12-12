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

## Final Core Features (migration `20261212_0003`)

Additive migration for BL-12 (sequence comparison), BL-11 (human review) and
BL-13 (batch processing). No existing column is removed or renamed.

### New tables

13. **`sequence_comparisons`** — Reproducible deterministic comparisons:
    `id`, `query_protein_id` / `target_protein_id` (nullable FK → `proteins`,
    `ON DELETE SET NULL`), `query_sequence_checksum` / `target_sequence_checksum`,
    lengths, coordinate frames, `algorithm`, `algorithm_version`,
    `alignment_config` (JSON), `result_payload` (JSON — the P3 result verbatim),
    `provenance` (JSON), `created_at`.
14. **`batch_jobs`** — Observable batch orchestration: `id`, `job_type`, `status`,
    `total_items`, `completed_items`, `failed_items`, `skipped_items`,
    `idempotency_key` (unique, nullable), `submitted_by`, `cancel_requested`,
    `error_message`, `created_at`, `started_at`, `completed_at`.
15. **`batch_job_items`** — Per-item state with isolated outcomes: `id`,
    `batch_id` (FK → `batch_jobs`, `ON DELETE CASCADE`), `sequence_index`,
    `item_key`, `status`, `attempts`, `retryable`, `input_payload`,
    `result_payload`, `error_code`, `error_message`, timestamps. **`UNIQUE(batch_id,
    item_key)`** prevents duplicate processing within one job.

### Additive columns on existing tables

| Table | New columns |
| :--- | :--- |
| `findings` | `version` (`INTEGER NOT NULL DEFAULT 0`) — optimistic-locking version for review decisions |
| `review_records` | `previous_status` (nullable), `record_type` (`decision`/`annotation`) |

### Status vocabularies (added in `app/domain/enums.py`)

- `ReviewRecordType`: `decision`, `annotation`
- `BatchJobStatus`: `queued`, `running`, `completed`, `completed_with_errors`, `failed`, `cancelled`
- `BatchItemStatus`: `pending`, `running`, `completed`, `failed`, `skipped`, `cancelled`

Review history is append-only: `review_records` rows are never updated or
deleted, and a decision never overwrites the original finding statement,
citations or evidence.
