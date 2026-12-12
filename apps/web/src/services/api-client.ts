/**
 * Re-exports the centralized ProtSynth API client and error classes so existing
 * imports from `@/services/api-client` remain 100% compatible without duplicating
 * transport logic. The single source of truth is `@/lib/api/client`.
 */

export {
  apiClient,
  ProtSynthApiClient,
  type HttpRequestOptions,
  type ReadinessProbeResult,
} from "@/lib/api/client";
export { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
export { API_ENDPOINTS } from "@/lib/api/endpoints";
