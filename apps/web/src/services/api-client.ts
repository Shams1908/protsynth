import { env } from "@/lib/env";
import type {
  ApiErrorResponse,
  Construct,
  Evidence,
  HealthResponse,
  PaginatedResponse,
  Protein,
  ProteinIngestionRequest,
  ProteinIngestionResponse,
  ProteinSearchRequest,
  ProteinSearchResponse,
  ReadinessResponse,
  Structure,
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

  getEvidence(evidenceId: string): Promise<Evidence> {
    return this.request<Evidence>(`/api/v1/evidence/${encodeURIComponent(evidenceId)}`);
  }
}

export const apiClient = new ProtSynthApiClient();
