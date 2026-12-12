import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { PaginatedResponse, Structure, StructureCoordinates } from "@/types/api";

export function fetchStructureById(
  structureId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<Structure> {
  return client.getStructure(structureId, signal);
}

export function fetchStructuresList(
  proteinId: string | null,
  limit = 100,
  offset = 0,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PaginatedResponse<Structure>> {
  return client.listStructures(proteinId, limit, offset, signal);
}

export function fetchStructureCoordinates(
  structureId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<StructureCoordinates> {
  return client.getStructureCoordinates(structureId, signal);
}
