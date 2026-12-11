import {
  apiClient,
  ProtSynthApiClient,
  type ReadinessProbeResult,
} from "@/lib/api/client";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { HealthResponse, ReadinessResponse } from "@/types/api";

export type BackendConnectivityState =
  | "checking"
  | "online_ready"
  | "online_not_ready"
  | "unavailable";

export interface SystemHealthSnapshot {
  state: BackendConnectivityState;
  health: HealthResponse | null;
  readiness: ReadinessResponse | null;
  readinessHttpStatus: number | null;
  lastCheckedAt: string;
  lastHealthyAt: string | null;
  error: ApiClientError | null;
}

/**
 * Probes both `GET /health` (liveness) and `GET /ready` (database + AI provider readiness)
 * independently so liveness is NEVER conflated with readiness.
 */
export async function checkBackendSystemStatus(
  previousLastHealthyAt: string | null = null,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<SystemHealthSnapshot> {
  const checkedAt = new Date().toISOString();

  let health: HealthResponse;
  try {
    health = await client.getHealth(signal);
  } catch (err) {
    return {
      state: "unavailable",
      health: null,
      readiness: null,
      readinessHttpStatus: null,
      lastCheckedAt: checkedAt,
      lastHealthyAt: previousLastHealthyAt,
      error: normalizeUnknownApiError(err),
    };
  }

  // Liveness succeeded -> record timestamp, now probe readiness separately
  const nextHealthyAt = health.status === "ok" ? checkedAt : previousLastHealthyAt;

  let readinessProbe: ReadinessProbeResult;
  try {
    readinessProbe = await client.probeReadiness(signal);
  } catch (err) {
    return {
      state: "online_not_ready",
      health,
      readiness: null,
      readinessHttpStatus: null,
      lastCheckedAt: checkedAt,
      lastHealthyAt: nextHealthyAt,
      error: normalizeUnknownApiError(err),
    };
  }

  const isFullyReady =
    health.status === "ok" &&
    readinessProbe.isReady &&
    readinessProbe.payload.status === "ready";

  return {
    state: isFullyReady ? "online_ready" : "online_not_ready",
    health,
    readiness: readinessProbe.payload,
    readinessHttpStatus: readinessProbe.httpStatus,
    lastCheckedAt: checkedAt,
    lastHealthyAt: nextHealthyAt,
    error: isFullyReady
      ? null
      : new ApiClientError(
          readinessProbe.httpStatus,
          "BACKEND_NOT_READY",
          `Service is online, but readiness is '${readinessProbe.payload.status}' (database: ${readinessProbe.payload.database}).`
        ),
  };
}
