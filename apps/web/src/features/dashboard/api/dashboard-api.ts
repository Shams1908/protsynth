import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { DashboardSummary } from "@/types/api";

/**
 * `GET /api/v1/dashboard/summary` — persisted record counts plus bounded
 * recent-activity collections. Every value is a real database aggregate.
 */
export function fetchDashboardSummary(
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<DashboardSummary> {
  return client.getDashboardSummary(signal);
}
