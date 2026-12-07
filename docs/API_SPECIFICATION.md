# API Specification

The machine-readable OpenAPI 3.1 specification is exported from FastAPI to `packages/contracts/openapi/openapi.json` via `make export-openapi`.

## Operational Endpoints
- `GET /health` — Liveness probe (no external calls).
- `GET /ready` — Readiness probe verifying database connectivity and reporting active AI provider mode.

## Versioned Endpoints (`/api/v1`)
- `GET /api/v1/proteins` — Paginated list of persisted proteins.
- `POST /api/v1/proteins/search` — Placeholder (`501 NOT_IMPLEMENTED`) until federated UniProt/local search is wired.
- `GET /api/v1/proteins/{protein_id}` — Fetch protein by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/constructs/{construct_id}` — Fetch construct by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/structures/{structure_id}` — Fetch structure by internal UUID (`404 NOT_FOUND` if absent).
- `GET /api/v1/evidence/{evidence_id}` — Fetch evidence record by internal UUID (`404 NOT_FOUND` if absent).

See `packages/contracts/CONVENTIONS.md` for error envelopes, pagination, and identifier rules.
