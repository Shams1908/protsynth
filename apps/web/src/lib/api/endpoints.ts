/**
 * Centralized API endpoint path builders aligned with `packages/contracts/openapi/openapi.json`
 * and FastAPI router conventions (`/health`, `/ready`, and `/api/v1/*`).
 */

export const API_ENDPOINTS = {
  health: "/health",
  ready: "/ready",

  proteins: {
    list: (limit = 20, offset = 0) => `/api/v1/proteins?limit=${limit}&offset=${offset}`,
    search: "/api/v1/proteins/search",
    ingest: "/api/v1/proteins/ingest",
    detail: (proteinId: string) => `/api/v1/proteins/${encodeURIComponent(proteinId)}`,
  },

  dossiers: {
    list: (limit = 20, offset = 0) => `/api/v1/dossiers?limit=${limit}&offset=${offset}`,
    detail: (dossierId: string) => `/api/v1/dossiers/${encodeURIComponent(dossierId)}`,
  },

  constructs: {
    detail: (constructId: string) => `/api/v1/constructs/${encodeURIComponent(constructId)}`,
  },

  structures: {
    detail: (structureId: string) => `/api/v1/structures/${encodeURIComponent(structureId)}`,
  },

  evidence: {
    detail: (evidenceId: string) => `/api/v1/evidence/${encodeURIComponent(evidenceId)}`,
  },
} as const;
