# ProtSynth Shared API Contracts

This package is the single source of truth for API contracts shared between the FastAPI backend (`services/api`) and the Next.js frontend (`apps/web`).

## Structure

- `openapi/openapi.json` — Machine-readable OpenAPI 3.1 specification generated directly from the FastAPI application (`make export-openapi`).
- `CONVENTIONS.md` — API versioning, error envelopes, pagination, identifier formats, and provenance conventions.

## Contract Workflow

1. Update Pydantic request/response schemas in `services/api/app/schemas/`.
2. Regenerate the OpenAPI specification:
   ```bash
   make export-openapi
   ```
3. Align frontend TypeScript types in `apps/web/src/types/api.ts` with `packages/contracts/openapi/openapi.json`.
4. Never define conflicting entity representations independently in the frontend and backend.
