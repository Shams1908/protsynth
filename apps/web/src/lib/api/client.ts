import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import { env } from "@/lib/env";
import type {
  ApiErrorResponse,
  Construct,
  Dossier,
  Evidence,
  HealthResponse,
  HttpValidationErrorResponse,
  PaginatedResponse,
  Protein,
  ProteinIngestRequest,
  ProteinIngestResponse,
  ProteinSearchRequest,
  ProteinSearchResponse,
  ReadinessResponse,
  Structure,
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
        // Default Starlette/FastAPI 404 {"detail": "Not Found"} indicates an unwired route,
        // whereas ProtSynth domain NotFoundError always returns {"error": {"code": "NOT_FOUND", ...}}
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
  // System Health & Readiness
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
    return this.get<PaginatedResponse<Protein>>(
      API_ENDPOINTS.proteins.list(limit, offset),
      { signal }
    );
  }

  searchProteins(
    payload: ProteinSearchRequest,
    signal?: AbortSignal
  ): Promise<ProteinSearchResponse> {
    return this.post<ProteinSearchResponse>(API_ENDPOINTS.proteins.search, payload, {
      signal,
    });
  }

  ingestProtein(
    payload: ProteinIngestRequest,
    signal?: AbortSignal
  ): Promise<ProteinIngestResponse> {
    return this.post<ProteinIngestResponse>(API_ENDPOINTS.proteins.ingest, payload, {
      signal,
    });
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
    signal?: AbortSignal
  ): Promise<PaginatedResponse<Dossier>> {
    const res = await this.get<PaginatedResponse<Dossier> | Dossier[]>(
      API_ENDPOINTS.dossiers.list(limit, offset),
      { signal }
    );
    if (Array.isArray(res)) {
      return {
        items: res,
        total: res.length,
        limit,
        offset,
      };
    }
    return res;
  }

  getDossier(dossierId: string, signal?: AbortSignal): Promise<Dossier> {
    return this.get<Dossier>(API_ENDPOINTS.dossiers.detail(dossierId), { signal });
  }

  // ---------------------------------------------------------------------------
  // Scientific Domain Entities (Constructs, Structures, Evidence)
  // ---------------------------------------------------------------------------

  getConstruct(constructId: string, signal?: AbortSignal): Promise<Construct> {
    return this.get<Construct>(API_ENDPOINTS.constructs.detail(constructId), { signal });
  }

  getStructure(structureId: string, signal?: AbortSignal): Promise<Structure> {
    return this.get<Structure>(API_ENDPOINTS.structures.detail(structureId), { signal });
  }

  getEvidence(evidenceId: string, signal?: AbortSignal): Promise<Evidence> {
    return this.get<Evidence>(API_ENDPOINTS.evidence.detail(evidenceId), { signal });
  }
}

export const apiClient = new ProtSynthApiClient();
