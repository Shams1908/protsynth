import { env } from "@/lib/env";
import type {
  AnalyticsOverview,
  ApiErrorResponse,
  Construct,
  DashboardSummary,
  Dossier,
  DossierDetail,
  Evidence,
  EvidenceListParams,
  HealthResponse,
  PaginatedResponse,
  Protein,
  ProteinIngestionRequest,
  ProteinIngestionResponse,
  ProteinSearchRequest,
  ProteinSearchResponse,
  ReadinessResponse,
  Structure,
  StructureCoordinates,
} from "@/types/api";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ProtSynthApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string = env.apiBaseUrl) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });

    if (!response.ok) {
      let code = "HTTP_ERROR";
      let message = `Request failed with status ${response.status}`;
      let details: Record<string, unknown> = {};
      try {
        const body = (await response.json()) as Partial<ApiErrorResponse>;
        if (body.error) {
          code = body.error.code;
          message = body.error.message;
          details = body.error.details ?? {};
        }
      } catch {
        // Non-JSON error body
      }
      throw new ApiClientError(response.status, code, message, details);
    }

    return (await response.json()) as T;
  }

  getHealth(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/health");
  }

  getReadiness(): Promise<ReadinessResponse> {
    return this.request<ReadinessResponse>("/ready");
  }

  listProteins(limit = 20, offset = 0): Promise<PaginatedResponse<Protein>> {
    return this.request<PaginatedResponse<Protein>>(
      `/api/v1/proteins?limit=${limit}&offset=${offset}`
    );
  }

  searchProteins(payload: ProteinSearchRequest): Promise<ProteinSearchResponse> {
    return this.request<ProteinSearchResponse>("/api/v1/proteins/search", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  /**
   * Explicitly ingest one protein by its external accession.
   *
   * This is a write action owned by the backend `ProteinIngestionService`; the
   * frontend only submits the accession and surfaces the returned outcome.
   */
  ingestProtein(accession: string): Promise<ProteinIngestionResponse> {
    const payload: ProteinIngestionRequest = { accession };
    return this.request<ProteinIngestionResponse>("/api/v1/proteins/ingest", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  getProtein(proteinId: string): Promise<Protein> {
    return this.request<Protein>(`/api/v1/proteins/${encodeURIComponent(proteinId)}`);
  }

  getConstruct(constructId: string): Promise<Construct> {
    return this.request<Construct>(`/api/v1/constructs/${encodeURIComponent(constructId)}`);
  }

  getStructure(structureId: string): Promise<Structure> {
    return this.request<Structure>(`/api/v1/structures/${encodeURIComponent(structureId)}`);
  }

  /** List persisted structures, optionally scoped to one protein UUID. */
  listStructures(
    proteinId: string | null,
    limit = 20,
    offset = 0
  ): Promise<PaginatedResponse<Structure>> {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (proteinId) params.set("protein_id", proteinId);
    return this.request<PaginatedResponse<Structure>>(`/api/v1/structures?${params.toString()}`);
  }

  /**
   * Retrieve PDB coordinates for a persisted structure through the backend.
   *
   * The backend resolves the external PDB id from the persisted structure; the
   * frontend never fetches RCSB directly and never supplies an arbitrary URL.
   */
  getStructureCoordinates(structureId: string): Promise<StructureCoordinates> {
    return this.request<StructureCoordinates>(
      `/api/v1/structures/${encodeURIComponent(structureId)}/coordinates`
    );
  }

  getEvidence(evidenceId: string): Promise<Evidence> {
    return this.request<Evidence>(`/api/v1/evidence/${encodeURIComponent(evidenceId)}`);
  }

  /** List evidence associated with a supported persisted entity (protein). */
  listEvidence(params: EvidenceListParams): Promise<PaginatedResponse<Evidence>> {
    const query = new URLSearchParams({
      entity_type: params.entity_type,
      entity_id: params.entity_id,
      limit: String(params.limit ?? 20),
      offset: String(params.offset ?? 0),
    });
    return this.request<PaginatedResponse<Evidence>>(`/api/v1/evidence?${query.toString()}`);
  }

  listDossiers(
    limit = 20,
    offset = 0,
    proteinId?: string | null
  ): Promise<PaginatedResponse<Dossier>> {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (proteinId) params.set("protein_id", proteinId);
    return this.request<PaginatedResponse<Dossier>>(`/api/v1/dossiers?${params.toString()}`);
  }

  getDossier(dossierId: string): Promise<DossierDetail> {
    return this.request<DossierDetail>(`/api/v1/dossiers/${encodeURIComponent(dossierId)}`);
  }

  /** Persisted record counts plus recent proteins and dossiers. */
  getDashboardSummary(): Promise<DashboardSummary> {
    return this.request<DashboardSummary>("/api/v1/dashboard/summary");
  }

  /** Database-derived distribution analytics (no time-series). */
  getAnalyticsOverview(): Promise<AnalyticsOverview> {
    return this.request<AnalyticsOverview>("/api/v1/analytics/overview");
  }
}

export const apiClient = new ProtSynthApiClient();
