import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { Evidence, EvidenceListParams, PaginatedResponse } from "@/types/api";

export function fetchEvidenceById(
  evidenceId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<Evidence> {
  return client.getEvidence(evidenceId, signal);
}

export function fetchEvidenceList(
  params: EvidenceListParams,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PaginatedResponse<Evidence>> {
  return client.listEvidence(params, signal);
}
