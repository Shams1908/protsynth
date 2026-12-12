import { env } from "@/lib/env";
import type {
  AnalyticsOverview,
  ApiErrorResponse,
  BatchCreateRequest,
  BatchJob,
  BatchJobDetail,
  BatchJobStatus,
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
  ReviewDecisionRequest,
  ReviewDetail,
  ReviewHistoryEntry,
  ReviewItem,
  ReviewStatus,
  SequenceComparison,
  SequenceComparisonRequest,
  Structure,
  StructureCoordinates,
  Synthesis,
  SynthesisRequest,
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

  // -------------------------------------------------------------------------
  // BL-12: deterministic sequence comparison
  // -------------------------------------------------------------------------
  compareSequences(payload: SequenceComparisonRequest): Promise<SequenceComparison> {
    return this.request<SequenceComparison>("/api/v1/comparisons/sequence", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  listComparisons(
    limit = 20,
    offset = 0,
    proteinId?: string | null
  ): Promise<PaginatedResponse<SequenceComparison>> {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (proteinId) params.set("protein_id", proteinId);
    return this.request<PaginatedResponse<SequenceComparison>>(
      `/api/v1/comparisons?${params.toString()}`
    );
  }

  getComparison(comparisonId: string): Promise<SequenceComparison> {
    return this.request<SequenceComparison>(
      `/api/v1/comparisons/${encodeURIComponent(comparisonId)}`
    );
  }

  // -------------------------------------------------------------------------
  // BL-11: human review
  // -------------------------------------------------------------------------
  listReviews(params: {
    review_status?: ReviewStatus | null;
    dossier_id?: string | null;
    protein_id?: string | null;
    limit?: number;
    offset?: number;
  } = {}): Promise<PaginatedResponse<ReviewItem>> {
    const query = new URLSearchParams({
      limit: String(params.limit ?? 20),
      offset: String(params.offset ?? 0),
    });
    if (params.review_status) query.set("review_status", params.review_status);
    if (params.dossier_id) query.set("dossier_id", params.dossier_id);
    if (params.protein_id) query.set("protein_id", params.protein_id);
    return this.request<PaginatedResponse<ReviewItem>>(`/api/v1/reviews?${query.toString()}`);
  }

  getReview(findingId: string): Promise<ReviewDetail> {
    return this.request<ReviewDetail>(`/api/v1/reviews/${encodeURIComponent(findingId)}`);
  }

  submitReviewDecision(
    findingId: string,
    payload: ReviewDecisionRequest
  ): Promise<ReviewDetail> {
    return this.request<ReviewDetail>(
      `/api/v1/reviews/${encodeURIComponent(findingId)}/decision`,
      { method: "POST", body: JSON.stringify(payload) }
    );
  }

  addReviewAnnotation(
    findingId: string,
    payload: { notes: string; reviewer?: string | null }
  ): Promise<ReviewHistoryEntry> {
    return this.request<ReviewHistoryEntry>(
      `/api/v1/reviews/${encodeURIComponent(findingId)}/annotations`,
      { method: "POST", body: JSON.stringify(payload) }
    );
  }

  // -------------------------------------------------------------------------
  // BL-09: evidence-grounded AI synthesis
  // -------------------------------------------------------------------------
  createSynthesis(payload: SynthesisRequest): Promise<Synthesis> {
    return this.request<Synthesis>("/api/v1/synthesis", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  copilotQuery(payload: SynthesisRequest): Promise<Synthesis> {
    return this.request<Synthesis>("/api/v1/copilot/query", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  listSyntheses(params: {
    protein_id?: string | null;
    dossier_id?: string | null;
    limit?: number;
    offset?: number;
  } = {}): Promise<PaginatedResponse<Synthesis>> {
    const query = new URLSearchParams({
      limit: String(params.limit ?? 20),
      offset: String(params.offset ?? 0),
    });
    if (params.protein_id) query.set("protein_id", params.protein_id);
    if (params.dossier_id) query.set("dossier_id", params.dossier_id);
    return this.request<PaginatedResponse<Synthesis>>(`/api/v1/synthesis?${query.toString()}`);
  }

  getSynthesis(synthesisId: string): Promise<Synthesis> {
    return this.request<Synthesis>(`/api/v1/synthesis/${encodeURIComponent(synthesisId)}`);
  }

  // -------------------------------------------------------------------------
  // BL-13: batch processing
  // -------------------------------------------------------------------------
  createBatch(payload: BatchCreateRequest): Promise<BatchJob> {
    return this.request<BatchJob>("/api/v1/batches", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  listBatches(
    limit = 20,
    offset = 0,
    status?: BatchJobStatus | null
  ): Promise<PaginatedResponse<BatchJob>> {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (status) params.set("status", status);
    return this.request<PaginatedResponse<BatchJob>>(`/api/v1/batches?${params.toString()}`);
  }

  getBatch(batchId: string): Promise<BatchJobDetail> {
    return this.request<BatchJobDetail>(`/api/v1/batches/${encodeURIComponent(batchId)}`);
  }

  retryBatch(batchId: string): Promise<BatchJob> {
    return this.request<BatchJob>(`/api/v1/batches/${encodeURIComponent(batchId)}/retry`, {
      method: "POST",
    });
  }

  cancelBatch(batchId: string): Promise<BatchJob> {
    return this.request<BatchJob>(`/api/v1/batches/${encodeURIComponent(batchId)}/cancel`, {
      method: "POST",
    });
  }
}

export const apiClient = new ProtSynthApiClient();
