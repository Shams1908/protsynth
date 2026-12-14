/**
 * Centralized API endpoint path builders aligned with the FastAPI routers
 * (`services/api/app/api/v1/`) and `packages/contracts/openapi/openapi.json`.
 *
 * All paths are relative to the configured `NEXT_PUBLIC_API_BASE_URL`. The
 * liveness/readiness probes live at the application root (`/health`, `/ready`);
 * every domain resource is versioned under `/api/v1`.
 */

function paginated(path: string, limit: number, offset: number, extra?: Record<string, string>): string {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    ...(extra ?? {}),
  });
  return `${path}?${params.toString()}`;
}

export const API_ENDPOINTS = {
  health: "/health",
  ready: "/ready",

  proteins: {
    list: (limit = 20, offset = 0) => paginated("/api/v1/proteins", limit, offset),
    search: "/api/v1/proteins/search",
    ingest: "/api/v1/proteins/ingest",
    detail: (proteinId: string) => `/api/v1/proteins/${encodeURIComponent(proteinId)}`,
    publications: (proteinId: string, limit = 20, offset = 0, relevanceTier?: string | null) =>
      paginated(
        `/api/v1/proteins/${encodeURIComponent(proteinId)}/publications`,
        limit,
        offset,
        relevanceTier ? { relevance_tier: relevanceTier } : undefined
      ),
    assessPublicationsRelevance: (proteinId: string) =>
      `/api/v1/proteins/${encodeURIComponent(proteinId)}/publications/assess-relevance`,
    extractEvidence: (proteinId: string, publicationId: string) =>
      `/api/v1/proteins/${encodeURIComponent(proteinId)}/publications/${encodeURIComponent(publicationId)}/extract-evidence`,
    extractionRuns: (proteinId: string, limit = 20, offset = 0) =>
      paginated(`/api/v1/proteins/${encodeURIComponent(proteinId)}/extraction-runs`, limit, offset),
  },

  literature: {
    search: "/api/v1/literature/search",
  },

  publications: {
    detail: (publicationId: string) => `/api/v1/publications/${encodeURIComponent(publicationId)}`,
    fullText: (publicationId: string, version?: number | null, sectionType?: string | null) => {
      const params = new URLSearchParams();
      if (version != null) params.set("version", String(version));
      if (sectionType) params.set("section_type", sectionType);
      const qs = params.toString();
      return `/api/v1/publications/${encodeURIComponent(publicationId)}/full-text${qs ? `?${qs}` : ""}`;
    },
    fullTextVersions: (publicationId: string, limit = 20, offset = 0) =>
      paginated(
        `/api/v1/publications/${encodeURIComponent(publicationId)}/full-text/versions`,
        limit,
        offset
      ),
  },

  dossiers: {
    list: (limit = 20, offset = 0, proteinId?: string | null) =>
      paginated("/api/v1/dossiers", limit, offset, proteinId ? { protein_id: proteinId } : undefined),
    detail: (dossierId: string) => `/api/v1/dossiers/${encodeURIComponent(dossierId)}`,
  },

  constructs: {
    detail: (constructId: string) => `/api/v1/constructs/${encodeURIComponent(constructId)}`,
  },

  structures: {
    list: (limit = 20, offset = 0, proteinId?: string | null) =>
      paginated("/api/v1/structures", limit, offset, proteinId ? { protein_id: proteinId } : undefined),
    detail: (structureId: string) => `/api/v1/structures/${encodeURIComponent(structureId)}`,
    coordinates: (structureId: string) =>
      `/api/v1/structures/${encodeURIComponent(structureId)}/coordinates`,
  },

  evidence: {
    list: (
      entityType: string,
      entityId: string,
      limit = 20,
      offset = 0,
      filters?: {
        claimCategory?: string | null;
        verificationStatus?: string | null;
      }
    ) => {
      const extra: Record<string, string> = {
        entity_type: entityType,
        entity_id: entityId,
      };
      if (filters?.claimCategory) extra.claim_category = filters.claimCategory;
      if (filters?.verificationStatus) extra.verification_status = filters.verificationStatus;
      return paginated("/api/v1/evidence", limit, offset, extra);
    },
    summary: (entityType: string, entityId: string) => {
      const params = new URLSearchParams({
        entity_type: entityType,
        entity_id: entityId,
      });
      return `/api/v1/evidence/summary?${params.toString()}`;
    },
    detail: (evidenceId: string) => `/api/v1/evidence/${encodeURIComponent(evidenceId)}`,
    review: (evidenceId: string) => `/api/v1/evidence/${encodeURIComponent(evidenceId)}/review`,
  },

  dashboard: {
    summary: "/api/v1/dashboard/summary",
  },

  analytics: {
    overview: "/api/v1/analytics/overview",
  },

  comparisons: {
    list: (limit = 20, offset = 0, proteinId?: string | null) =>
      paginated("/api/v1/comparisons", limit, offset, proteinId ? { protein_id: proteinId } : undefined),
    create: "/api/v1/comparisons/sequence",
    detail: (comparisonId: string) => `/api/v1/comparisons/${encodeURIComponent(comparisonId)}`,
  },

  reviews: {
    list: (limit = 20, offset = 0, filters?: Record<string, string>) =>
      paginated("/api/v1/reviews", limit, offset, filters),
    detail: (findingId: string) => `/api/v1/reviews/${encodeURIComponent(findingId)}`,
    decision: (findingId: string) =>
      `/api/v1/reviews/${encodeURIComponent(findingId)}/decision`,
    annotations: (findingId: string) =>
      `/api/v1/reviews/${encodeURIComponent(findingId)}/annotations`,
  },

  synthesis: {
    list: (limit = 20, offset = 0, filters?: Record<string, string>) =>
      paginated("/api/v1/synthesis", limit, offset, filters),
    create: "/api/v1/synthesis",
    detail: (synthesisId: string) => `/api/v1/synthesis/${encodeURIComponent(synthesisId)}`,
  },

  copilot: {
    query: "/api/v1/copilot/query",
  },

  batches: {
    list: (limit = 20, offset = 0, status?: string | null) =>
      paginated("/api/v1/batches", limit, offset, status ? { status } : undefined),
    create: "/api/v1/batches",
    detail: (batchId: string) => `/api/v1/batches/${encodeURIComponent(batchId)}`,
    retry: (batchId: string) => `/api/v1/batches/${encodeURIComponent(batchId)}/retry`,
    cancel: (batchId: string) => `/api/v1/batches/${encodeURIComponent(batchId)}/cancel`,
  },
} as const;
