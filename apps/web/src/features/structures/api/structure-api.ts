import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { Structure } from "@/types/api";

export function fetchStructureById(
  structureId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<Structure> {
  return client.getStructure(structureId, signal);
}
