import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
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
  EvidenceDetail,
  EvidenceEntityType,
  EvidenceListParams,
  EvidenceReviewRequest,
  EvidenceSummary,
  ExtractionRun,
  HealthResponse,
  HttpValidationErrorResponse,
  PaginatedResponse,
  Protein,
  ProteinIngestRequest,
  ProteinIngestResponse,
  ProteinSearchRequest,
  ProteinSearchResponse,
  PublicationFullTextVersion,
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

export interface HttpRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

export interface ReadinessProbeResult {
  httpStatus: number;
  isReady: boolean;
  payload: ReadinessResponse;
}

export class ProtSynthApiClient {
  readonly baseUrl: string;

  constructor(baseUrl: string = env.apiBaseUrl) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async request<T>(path: string, options?: HttpRequestOptions): Promise<T> {
    const { body, headers, ...restInit } = options ?? {};

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...restInit,
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        ...(body !== undefined
          ? { body: typeof body === "string" ? body : JSON.stringify(body) }
          : {}),
      });
    } catch (networkErr) {
      throw normalizeUnknownApiError(networkErr);
    }

    if (!response.ok) {
      throw await this.parseErrorResponse(response, path);
    }

    return (await response.json()) as T;
  }

  private async parseErrorResponse(response: Response, path: string): Promise<ApiClientError> {
    let code = "HTTP_ERROR";
    let message = `Request to ${path} failed with HTTP ${response.status}`;
    let details: Record<string, unknown> = {};
    let requestId: string | null = null;

    try {
      const parsed = (await response.json()) as Partial<ApiErrorResponse> &
        HttpValidationErrorResponse & { detail?: unknown };

      if (parsed && typeof parsed === "object" && parsed.error) {
        code = parsed.error.code || code;
        message = parsed.error.message || message;
        details = parsed.error.details ?? {};
        requestId = parsed.error.request_id ?? null;
      } else if (Array.isArray(parsed?.detail)) {
        code = "VALIDATION_ERROR";
        message = parsed.detail
          .map((d) => `${d.loc?.join(".") ?? "field"}: ${d.msg}`)
          .join("; ");
        details = { validation_errors: parsed.detail };
      } else if (typeof parsed?.detail === "string") {
        // Default Starlette/FastAPI 404 {"detail": "Not Found"} indicates an unwired
        // route; ProtSynth domain errors always return {"error": {"code": ...}}.
        if (response.status === 404 && parsed.detail === "Not Found") {
          code = "ROUTE_UNAVAILABLE";
          message = `Endpoint ${path} is not registered on the active FastAPI server.`;
        } else {
          message = parsed.detail;
        }
      }
    } catch {
      // Non-JSON body
    }

    return new ApiClientError(response.status, code, message, details, requestId);
  }

  get<T>(path: string, init?: Omit<HttpRequestOptions, "method" | "body">): Promise<T> {
    return this.request<T>(path, { ...init, method: "GET" });
  }

  post<T>(
    path: string,
    payload?: unknown,
    init?: Omit<HttpRequestOptions, "method" | "body">
  ): Promise<T> {
    return this.request<T>(path, { ...init, method: "POST", body: payload });
  }

  // ---------------------------------------------------------------------------
  // System health & readiness
  // ---------------------------------------------------------------------------

  getHealth(signal?: AbortSignal): Promise<HealthResponse> {
    return this.get<HealthResponse>(API_ENDPOINTS.health, { signal });
  }

  getReadiness(signal?: AbortSignal): Promise<ReadinessResponse> {
    return this.get<ReadinessResponse>(API_ENDPOINTS.ready, { signal });
  }

  /**
   * Probes `/ready` while preserving the structured `ReadinessResponse` JSON payload
   * even when FastAPI returns HTTP 503 (`status: "degraded"`, `database: "unavailable"`).
   */
  async probeReadiness(signal?: AbortSignal): Promise<ReadinessProbeResult> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${API_ENDPOINTS.ready}`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal,
      });
    } catch (err) {
      throw normalizeUnknownApiError(err);
    }

    if (response.status === 200 || response.status === 503) {
      const payload = (await response.json()) as ReadinessResponse;
      return {
        httpStatus: response.status,
        isReady: response.status === 200 && payload.status === "ready",
        payload,
      };
    }

    throw await this.parseErrorResponse(response, API_ENDPOINTS.ready);
  }

  // ---------------------------------------------------------------------------
  // Proteins
  // ---------------------------------------------------------------------------

  listProteins(
    limit = 20,
    offset = 0,
    signal?: AbortSignal
  ): Promise<PaginatedResponse<Protein>> {
    return this.get<PaginatedResponse<Protein>>(API_ENDPOINTS.proteins.list(limit, offset), {
      signal,
    });
  }

  searchProteins(
    payload: ProteinSearchRequest,
    signal?: AbortSignal
  ): Promise<ProteinSearchResponse> {
    return this.post<ProteinSearchResponse>(API_ENDPOINTS.proteins.search, payload, { signal });
  }

  /**
   * Explicitly ingest one protein by its external accession.
   *
   * Accepts either a validated request object or a raw accession string. This is a
   * write action owned by the backend ingestion service; the frontend only submits
   * the accession and surfaces the returned outcome.
   */
  ingestProtein(
    payload: ProteinIngestRequest | string,
    signal?: AbortSignal
  ): Promise<ProteinIngestResponse> {
    const request: ProteinIngestRequest =
      typeof payload === "string" ? { accession: payload } : payload;
    return this.post<ProteinIngestResponse>(API_ENDPOINTS.proteins.ingest, request, { signal });
  }

  getProtein(proteinId: string, signal?: AbortSignal): Promise<Protein> {
    return this.get<Protein>(API_ENDPOINTS.proteins.detail(proteinId), { signal });
  }

  // ---------------------------------------------------------------------------
  // Dossiers
  // ---------------------------------------------------------------------------

  async listDossiers(
    limit = 20,
    offset = 0,
    proteinId: string | null = null,
    signal?: AbortSignal
  ): Promise<PaginatedResponse<Dossier>> {
    return this.get<PaginatedResponse<Dossier>>(
      API_ENDPOINTS.dossiers.list(limit, offset, proteinId),
      { signal }
    );
  }

  getDossier(dossierId: string, signal?: AbortSignal): Promise<DossierDetail> {
    return this.get<DossierDetail>(API_ENDPOINTS.dossiers.detail(dossierId), { signal });
  }

  // ---------------------------------------------------------------------------
  // Scientific domain entities (constructs, structures, evidence)
  // ---------------------------------------------------------------------------

  getConstruct(constructId: string, signal?: AbortSignal): Promise<Construct> {
    return this.get<Construct>(API_ENDPOINTS.constructs.detail(constructId), { signal });
  }

  getStructure(structureId: string, signal?: AbortSignal): Promise<Structure> {
    return this.get<Structure>(API_ENDPOINTS.structures.detail(structureId), { signal });
  }

  /** List persisted structures, optionally scoped to one protein UUID. */
  listStructures(
    proteinId: string | null = null,
    limit = 20,
    offset = 0,
    signal?: AbortSignal
  ): Promise<PaginatedResponse<Structure>> {
    return this.get<PaginatedResponse<Structure>>(
      API_ENDPOINTS.structures.list(limit, offset, proteinId),
      { signal }
    );
  }

  /**
   * Retrieve PDB coordinates for a persisted structure through the backend.
   *
   * The backend resolves the external PDB id from the persisted structure; the
   * browser never fetches RCSB directly and never supplies an arbitrary URL.
   */
  getStructureCoordinates(
    structureId: string,
    signal?: AbortSignal
  ): Promise<StructureCoordinates> {
    return this.get<StructureCoordinates>(API_ENDPOINTS.structures.coordinates(structureId), {
      signal,
    });
  }

  getEvidence(evidenceId: string, signal?: AbortSignal): Promise<EvidenceDetail> {
    return this.get<EvidenceDetail>(API_ENDPOINTS.evidence.detail(evidenceId), { signal });
  }

  /** List evidence associated with a supported persisted entity (protein). */
  listEvidence(
    params: EvidenceListParams,
    signal?: AbortSignal
  ): Promise<PaginatedResponse<Evidence>> {
    return this.get<PaginatedResponse<Evidence>>(
      API_ENDPOINTS.evidence.list(
        params.entity_type,
        params.entity_id,
        params.limit ?? 20,
        params.offset ?? 0,
        {
          claimCategory: params.claim_category ?? null,
          verificationStatus: params.verification_status ?? null,
        }
      ),
      { signal }
    );
  }

  /** Database-aggregated evidence counts by verification status and claim category. */
  getEvidenceSummary(
    entityType: EvidenceEntityType,
    entityId: string,
    signal?: AbortSignal
  ): Promise<EvidenceSummary> {
    return this.get<EvidenceSummary>(API_ENDPOINTS.evidence.summary(entityType, entityId), {
      signal,
    });
  }

  /** Submit a verify/reject/dispute decision, annotation, or typed correction. */
  reviewEvidence(
    evidenceId: string,
    payload: EvidenceReviewRequest,
    signal?: AbortSignal
  ): Promise<EvidenceDetail> {
    return this.post<EvidenceDetail>(API_ENDPOINTS.evidence.review(evidenceId), payload, {
      signal,
    });
  }

  /** List persisted extraction runs for a protein. */
  listExtractionRuns(
    proteinId: string,
    limit = 20,
    offset = 0,
    signal?: AbortSignal
  ): Promise<PaginatedResponse<ExtractionRun>> {
    return this.get<PaginatedResponse<ExtractionRun>>(
      API_ENDPOINTS.proteins.extractionRuns(proteinId, limit, offset),
      { signal }
    );
  }

  /** Retrieve persisted parsed full text for a publication. */
  getPublicationFullText(
    publicationId: string,
    options?: { version?: number | null; sectionType?: string | null },
    signal?: AbortSignal
  ): Promise<PublicationFullTextVersion> {
    return this.get<PublicationFullTextVersion>(
      API_ENDPOINTS.publications.fullText(
        publicationId,
        options?.version ?? null,
        options?.sectionType ?? null
      ),
      { signal }
    );
  }

  // ---------------------------------------------------------------------------
  // Dashboard & analytics
  // ---------------------------------------------------------------------------

  /** Persisted record counts plus recent proteins and dossiers. */
  getDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
    return this.get<DashboardSummary>(API_ENDPOINTS.dashboard.summary, { signal });
  }

  /** Database-derived distribution analytics (no time-series). */
  getAnalyticsOverview(signal?: AbortSignal): Promise<AnalyticsOverview> {
    return this.get<AnalyticsOverview>(API_ENDPOINTS.analytics.overview, { signal });
  }

  // ---------------------------------------------------------------------------
  // BL-12: deterministic sequence comparison
  // ---------------------------------------------------------------------------

  compareSequences(
    payload: SequenceComparisonRequest,
    signal?: AbortSignal
  ): Promise<SequenceComparison> {
    return this.post<SequenceComparison>(API_ENDPOINTS.comparisons.create, payload, { signal });
  }

  listComparisons(
    limit = 20,
    offset = 0,
    proteinId: string | null = null,
    signal?: AbortSignal
  ): Promise<PaginatedResponse<SequenceComparison>> {
    return this.get<PaginatedResponse<SequenceComparison>>(
      API_ENDPOINTS.comparisons.list(limit, offset, proteinId),
      { signal }
    );
  }

  getComparison(comparisonId: string, signal?: AbortSignal): Promise<SequenceComparison> {
    return this.get<SequenceComparison>(API_ENDPOINTS.comparisons.detail(comparisonId), {
      signal,
    });
  }

  // ---------------------------------------------------------------------------
  // BL-11: human review
  // ---------------------------------------------------------------------------

  listReviews(
    params: {
      review_status?: ReviewStatus | null;
      dossier_id?: string | null;
      protein_id?: string | null;
      limit?: number;
      offset?: number;
    } = {},
    signal?: AbortSignal
  ): Promise<PaginatedResponse<ReviewItem>> {
    const filters: Record<string, string> = {};
    if (params.review_status) filters.review_status = params.review_status;
    if (params.dossier_id) filters.dossier_id = params.dossier_id;
    if (params.protein_id) filters.protein_id = params.protein_id;

    return this.get<PaginatedResponse<ReviewItem>>(
      API_ENDPOINTS.reviews.list(params.limit ?? 20, params.offset ?? 0, filters),
      { signal }
    );
  }

  getReview(findingId: string, signal?: AbortSignal): Promise<ReviewDetail> {
    return this.get<ReviewDetail>(API_ENDPOINTS.reviews.detail(findingId), { signal });
  }

  submitReviewDecision(
    findingId: string,
    payload: ReviewDecisionRequest,
    signal?: AbortSignal
  ): Promise<ReviewDetail> {
    return this.post<ReviewDetail>(API_ENDPOINTS.reviews.decision(findingId), payload, { signal });
  }

  addReviewAnnotation(
    findingId: string,
    payload: { notes: string; reviewer?: string | null },
    signal?: AbortSignal
  ): Promise<ReviewHistoryEntry> {
    return this.post<ReviewHistoryEntry>(API_ENDPOINTS.reviews.annotations(findingId), payload, {
      signal,
    });
  }

  // ---------------------------------------------------------------------------
  // BL-09: evidence-grounded AI synthesis
  // ---------------------------------------------------------------------------

  createSynthesis(payload: SynthesisRequest, signal?: AbortSignal): Promise<Synthesis> {
    return this.post<Synthesis>(API_ENDPOINTS.synthesis.create, payload, { signal });
  }

  copilotQuery(payload: SynthesisRequest, signal?: AbortSignal): Promise<Synthesis> {
    return this.post<Synthesis>(API_ENDPOINTS.copilot.query, payload, { signal });
  }

  listSyntheses(
    params: {
      protein_id?: string | null;
      dossier_id?: string | null;
      limit?: number;
      offset?: number;
    } = {},
    signal?: AbortSignal
  ): Promise<PaginatedResponse<Synthesis>> {
    const filters: Record<string, string> = {};
    if (params.protein_id) filters.protein_id = params.protein_id;
    if (params.dossier_id) filters.dossier_id = params.dossier_id;

    return this.get<PaginatedResponse<Synthesis>>(
      API_ENDPOINTS.synthesis.list(params.limit ?? 20, params.offset ?? 0, filters),
      { signal }
    );
  }

  getSynthesis(synthesisId: string, signal?: AbortSignal): Promise<Synthesis> {
    return this.get<Synthesis>(API_ENDPOINTS.synthesis.detail(synthesisId), { signal });
  }

  // ---------------------------------------------------------------------------
  // BL-13: batch processing
  // ---------------------------------------------------------------------------

  createBatch(payload: BatchCreateRequest, signal?: AbortSignal): Promise<BatchJob> {
    return this.post<BatchJob>(API_ENDPOINTS.batches.create, payload, { signal });
  }

  listBatches(
    limit = 20,
    offset = 0,
    status?: BatchJobStatus | null,
    signal?: AbortSignal
  ): Promise<PaginatedResponse<BatchJob>> {
    return this.get<PaginatedResponse<BatchJob>>(
      API_ENDPOINTS.batches.list(limit, offset, status),
      { signal }
    );
  }

  getBatch(batchId: string, signal?: AbortSignal): Promise<BatchJobDetail> {
    return this.get<BatchJobDetail>(API_ENDPOINTS.batches.detail(batchId), { signal });
  }

  retryBatch(batchId: string, signal?: AbortSignal): Promise<BatchJob> {
    return this.post<BatchJob>(API_ENDPOINTS.batches.retry(batchId), undefined, { signal });
  }

  cancelBatch(batchId: string, signal?: AbortSignal): Promise<BatchJob> {
    return this.post<BatchJob>(API_ENDPOINTS.batches.cancel(batchId), undefined, { signal });
  }
}

export const apiClient = new ProtSynthApiClient();
