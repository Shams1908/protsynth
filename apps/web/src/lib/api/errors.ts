/**
 * Standardized API error classification for ProtSynth frontend integration.
 *
 * Distinguishes:
 * - Network / connection unavailability (`status === 0`)
 * - Unimplemented or missing backend routes (`501 NOT_IMPLEMENTED`, or `404` without structured domain NOT_FOUND envelope)
 * - Domain entity `404 NOT_FOUND` (`code === "NOT_FOUND"`)
 * - Validation failures (`422`) and conflicts (`409`)
 */

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
    requestId: string | null = null
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  get isNetworkUnavailable(): boolean {
    return this.status === 0 || this.code === "NETWORK_UNAVAILABLE";
  }

  get isNotImplemented(): boolean {
    return (
      this.status === 501 ||
      this.code === "NOT_IMPLEMENTED" ||
      this.code === "ROUTE_UNAVAILABLE"
    );
  }

  get isNotFound(): boolean {
    return this.status === 404 && this.code !== "ROUTE_UNAVAILABLE";
  }

  get isValidationError(): boolean {
    return this.status === 422 || this.code === "VALIDATION_ERROR" || this.code === "INVALID_ACCESSION";
  }

  get isConflict(): boolean {
    return this.status === 409 || this.code === "DUPLICATE_RECORD" || this.code === "CONFLICT";
  }
}

export function normalizeUnknownApiError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return new ApiClientError(0, "REQUEST_ABORTED", "Request was cancelled.");
    }
    return new ApiClientError(
      0,
      "NETWORK_UNAVAILABLE",
      `Unable to reach ProtSynth API (${error.message}). Verify the FastAPI server is running.`
    );
  }
  return new ApiClientError(
    0,
    "NETWORK_UNAVAILABLE",
    "Unable to connect to the ProtSynth backend service."
  );
}
