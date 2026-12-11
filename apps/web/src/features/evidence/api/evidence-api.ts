import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { Evidence } from "@/types/api";

export function fetchEvidenceById(
  evidenceId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<Evidence> {
  return client.getEvidence(evidenceId, signal);
}
