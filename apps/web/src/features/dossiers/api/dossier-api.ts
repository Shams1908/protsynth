import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { Dossier, DossierDetail, PaginatedResponse } from "@/types/api";

export function fetchDossiersList(
  limit = 20,
  offset = 0,
  proteinId: string | null = null,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PaginatedResponse<Dossier>> {
  return client.listDossiers(limit, offset, proteinId, signal);
}

export function fetchDossierById(
  dossierId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<DossierDetail> {
  return client.getDossier(dossierId, signal);
}
