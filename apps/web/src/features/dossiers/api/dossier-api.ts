import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { Dossier, PaginatedResponse } from "@/types/api";

export function fetchDossiersList(
  limit = 20,
  offset = 0,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PaginatedResponse<Dossier>> {
  return client.listDossiers(limit, offset, signal);
}

export function fetchDossierById(
  dossierId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<Dossier> {
  return client.getDossier(dossierId, signal);
}
