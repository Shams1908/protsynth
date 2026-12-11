/**
 * Re-exports the centralized ProtSynth API client and error classes so existing
 * imports from `@/services/api-client` remain 100% compatible without duplicating logic.
 */

export {
  apiClient,
  ProtSynthApiClient,
  type HttpRequestOptions,
  type ReadinessProbeResult,
} from "@/lib/api/client";
export { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
export { API_ENDPOINTS } from "@/lib/api/endpoints";
