# API Specification

The machine-readable OpenAPI 3.1 specification is exported from FastAPI to `packages/contracts/openapi/openapi.json` via `make export-openapi`.

## Operational Endpoints

- `GET /health` — Liveness probe (no external calls).
- `GET /ready` — Readiness probe verifying database connectivity and reporting active AI provider mode.

## Versioned Endpoints (`/api/v1`)

### Implemented

- `GET /api/v1/proteins` — Paginated list of persisted proteins (deterministic order, no external calls).
- `POST /api/v1/proteins/search` — Federated protein search. Returns persisted matches plus non-persisted external (UniProt) `external_candidates`; **search never persists**. The external index is consulted only when the local store yields no match.
- `POST /api/v1/proteins/ingest` — Retrieve and persist one protein by external accession through the P2 ingestion service (atomic; reports `created` / `updated` / `unchanged` and snapshot creation).
- `GET /api/v1/proteins/{protein_id}` — Fetch protein by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/dossiers` — Paginated list of persisted dossiers (deterministic order). Optional `protein_id` filter scopes the listing to one persisted protein.
- `GET /api/v1/dossiers/{dossier_id}` — Fetch a dossier by internal UUID with its evidence references (`404 NOT_FOUND` if absent).
- `GET /api/v1/constructs/{construct_id}` — Fetch construct by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/structures` — Paginated list of persisted structures (deterministic order). Optional `protein_id` filter scopes the listing to one persisted protein.
- `GET /api/v1/structures/{structure_id}` — Fetch structure by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/structures/{structure_id}/coordinates` — Retrieve PDB coordinates for a persisted structure through the RCSB integration. The external PDB id is resolved from the persisted record; no client-supplied URL is accepted. Errors distinguish not-found (`404`), unavailable external structure (`404`), upstream timeout (`504`), and integration/invalid-data failures (`502`).
- `GET /api/v1/evidence?entity_type=protein&entity_id={uuid}` — Paginated evidence associated with a supported persisted entity. `protein` is the only supported discriminator today; unsupported types return `422 UNSUPPORTED_ENTITY_TYPE`.
- `GET /api/v1/evidence/{evidence_id}` — Fetch evidence record by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/dashboard/summary` — Persisted counts (`proteins`, `dossiers`, `evidence`, `structures`) plus recent proteins and dossiers. Recent lists use real DB timestamps and are bounded by a documented window (`recent_window_days = 30`), ordered newest-first with a stable tie-break on the UUID. An empty database returns zero counts and empty collections.
- `GET /api/v1/analytics/overview` — Database-derived distributions only: proteins by organism and source, dossiers by status, evidence by verification status, structures by type and source. No time-series are exposed (see below).

### Operational semantics

- `GET /health` is a **liveness** probe: it never calls external services or the database and returns only `status`, `service`, `version`, `environment` (no credentials, connection strings, or infrastructure details).
- `GET /ready` is a **readiness** probe: it executes a lightweight `SELECT 1` against the database. It returns `200` with `database = "connected"` when reachable, and `503` with `status = "degraded"`, `database = "unavailable"` when the database is not reachable. A database failure is never reported as healthy readiness.

### Metric definitions and time semantics

- Dashboard `counts.*` are `COUNT(*)` aggregates over the persisted tables. External search candidates and synthetic/demo structures are never counted (they are not persisted).
- `recent_window_days` (currently `30`) bounds the dashboard's `recent_proteins` (by `proteins.created_at`) and `recent_dossiers` (by `dossiers.updated_at`). Windows are computed against the current UTC time; timestamps are stored as timezone-aware values.
- Analytics distributions are computed with SQL `GROUP BY`. A missing protein `organism` is returned as `null` (rendered by the client as “Not provided”) rather than being coerced into a real category. Buckets are ordered by descending count then ascending value for determinism across SQLite and PostgreSQL.
- **Time-series are intentionally not implemented.** Date bucketing (`date_trunc`/`strftime`) and timezone handling differ between SQLite (tests) and PostgreSQL (production); supporting them portably would require dialect-specific SQL, which is out of scope for this wave. No trend data is fabricated.

Search and ingestion are deliberately distinct operations: search is read-only
and never writes; accession-specific ingestion is the only API path that
retrieves an external source payload and persists it. Only UniProt is wired for
protein retrieval; RCSB PDB is wired for read-only coordinate retrieval. Europe
PMC/PubMed, AlphaFold DB, and PDBe-SIFTS remain unimplemented.

### Wave 4 — Sequence Comparison, Human Review, AI Synthesis, Batch (implemented)

#### BL-12 Deterministic sequence comparison

- `POST /api/v1/comparisons/sequence` — Resolve two persisted proteins (or two
  explicitly supplied sequences), validate/normalize them, compute a global
  Needleman–Wunsch alignment with the P3 `SequenceComparer`, and persist the
  result. Request: `SequenceComparisonCreate`; response: `SequenceComparisonRead`.
  Invalid sequences → `422 INVALID_SEQUENCE`; unknown protein → `404 NOT_FOUND`.
- `GET /api/v1/comparisons` — Paginated comparison history (newest first),
  optional `protein_id` scope.
- `GET /api/v1/comparisons/{comparison_id}` — A persisted comparison
  (`404 NOT_FOUND` if absent).

The response carries input checksums, identity, coverage, aligned length,
aligned gapped sequences, typed differences, alignment blocks, coordinate frames,
algorithm/version, alignment configuration, provenance and creation time. The
frontend never recomputes an alignment.

#### BL-11 Human review

The review subject is a persisted `Finding` (the review item id is the finding
UUID). Decisions are append-only `ReviewRecord` rows.

- `GET /api/v1/reviews` — Paginated review items, filterable by
  `review_status` (default `pending`), `dossier_id`, and `protein_id`.
- `GET /api/v1/reviews/{finding_id}` — Original finding, support status, resolved
  evidence citations, AI/run provenance, current version and full history.
- `POST /api/v1/reviews/{finding_id}/decision` — Record `approved` / `rejected` /
  `revised` (`ReviewDecisionRequest`). Invalid lifecycle transitions →
  `409 INVALID_REVIEW_TRANSITION`; stale `expected_version` →
  `409 REVIEW_CONFLICT`.
- `POST /api/v1/reviews/{finding_id}/annotations` — Append a reviewer annotation
  without changing the decision state.

#### BL-09 Evidence-grounded AI synthesis / Copilot

Synthesis is persisted as a `ProcessingRun` of type `ai_synthesis`. Every
citation is validated against the supplied evidence set (unknown ids and
non-verbatim quotes reject the output with `422 INVALID_SYNTHESIS_OUTPUT`).

- `POST /api/v1/synthesis` — `SynthesisRequest` (`research_question` + exactly one
  of `protein_id`/`dossier_id`) → `SynthesisRead`. Creates pending `Finding`
  rows for researcher review.
- `GET /api/v1/synthesis` — Paginated syntheses for a protein or dossier;
  `superseded_by` flags a newer result for the same dossier.
- `GET /api/v1/synthesis/{synthesis_id}` — One persisted synthesis.
- `POST /api/v1/copilot/query` — Conversational alias over the same service.

Provider failure is honest: not configured → `503 AI_PROVIDER_UNAVAILABLE`;
provider error/timeout → `502 AI_PROVIDER_ERROR` / `504 AI_PROVIDER_TIMEOUT`.

#### BL-13 Batch processing

- `POST /api/v1/batches` — Submit up to 50 accessions for the existing
  `protein_ingestion` workflow (`BatchCreateRequest` → `BatchJobRead`).
  Invalid/oversized submissions → `422 INVALID_BATCH`.
- `GET /api/v1/batches` — Paginated batch jobs (optional `status` filter).
- `GET /api/v1/batches/{batch_id}` — Job plus item-level outcomes.
- `POST /api/v1/batches/{batch_id}/retry` — Requeue retryable failed items.
- `POST /api/v1/batches/{batch_id}/cancel` — Cooperative cancellation.

Job statuses: `queued`, `running`, `completed`, `completed_with_errors`,
`failed`, `cancelled`. Item statuses: `pending`, `running`, `completed`,
`failed`, `skipped`, `cancelled`. Progress is computed only from persisted item
state. Runtime limitation: execution is **in-process** (no external worker);
restart recovery marks interrupted jobs failed rather than completed.

### Planned, not implemented

- `POST /api/v1/dossiers` (explicit dossier creation) — planned.
- Evidence set management (`POST /api/v1/dossiers/{dossier_id}/evidence`) — planned.
- `GET /api/v1/processing-runs` and `GET /api/v1/processing-runs/{run_id}` — planned.
- `GET /api/v1/source-snapshots/latest` — planned.
- Residue-mapping endpoints — planned.

Endpoints are added only when their deterministic retrieval/mapping logic and
tests exist. The new Pydantic schemas live in `services/api/app/schemas/` and are
covered by tests; schemas that no route references do **not** appear in
`packages/contracts/openapi/openapi.json`.

See `packages/contracts/CONVENTIONS.md` for error envelopes, pagination, and identifier rules, and `docs/SCIENTIFIC_DATA_CONTRACTS.md` for the Person 3 scientific interfaces.
