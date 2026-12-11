# API Specification

The machine-readable OpenAPI 3.1 specification is exported from FastAPI to `packages/contracts/openapi/openapi.json` via `make export-openapi`.

## Operational Endpoints

- `GET /health` — Liveness probe (no external calls).
- `GET /ready` — Readiness probe verifying database connectivity and reporting active AI provider mode.

## Versioned Endpoints (`/api/v1`)

### Implemented

- `GET /api/v1/proteins` — Paginated list of persisted proteins.
- `POST /api/v1/proteins/search` — Placeholder (`501 NOT_IMPLEMENTED`) until federated UniProt/local search is wired.
- `GET /api/v1/proteins/{protein_id}` — Fetch protein by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/constructs/{construct_id}` — Fetch construct by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/structures/{structure_id}` — Fetch structure by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/evidence/{evidence_id}` — Fetch evidence record by internal UUID (`404 NOT_FOUND` if absent).

### Planned, not implemented

The Evidence Engine foundation adds models, Pydantic schemas, and repositories
for dossiers, findings, processing runs, and source snapshots, but **no
endpoints are wired for them yet**. The following are planned and deliberately
absent from the running API:

- `GET/POST /api/v1/dossiers` and `GET /api/v1/dossiers/{dossier_id}` — planned.
- Evidence set management (`POST /api/v1/dossiers/{dossier_id}/evidence`) — planned.
- `GET /api/v1/dossiers/{dossier_id}/findings` (with review-status filter) — planned.
- `POST /api/v1/findings/{finding_id}/review` (revise/approve/reject) — planned.
- `GET /api/v1/processing-runs` and `GET /api/v1/processing-runs/{run_id}` — planned.
- `GET /api/v1/source-snapshots/latest` — planned.
- Residue-mapping and sequence-comparison endpoints — planned.

Endpoints are added only when their deterministic retrieval/mapping logic and
tests exist. The new Pydantic schemas live in `services/api/app/schemas/` and are
covered by tests, but they do **not** appear in `packages/contracts/openapi/openapi.json`
until a route references them.

See `packages/contracts/CONVENTIONS.md` for error envelopes, pagination, and identifier rules, and `docs/SCIENTIFIC_DATA_CONTRACTS.md` for the Person 3 scientific interfaces.
