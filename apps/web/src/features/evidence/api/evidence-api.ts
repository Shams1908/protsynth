import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type {
  Evidence,
  EvidenceDetail,
  EvidenceEntityType,
  EvidenceListParams,
  EvidenceReviewRequest,
  EvidenceSummary,
  ExtractionRun,
  PaginatedResponse,
  PublicationFullTextVersion,
} from "@/types/api";

export function fetchEvidenceById(
  evidenceId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<EvidenceDetail> {
  return client.getEvidence(evidenceId, signal);
}

export function fetchEvidenceList(
  params: EvidenceListParams,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PaginatedResponse<Evidence>> {
  return client.listEvidence(params, signal);
}

export function fetchEvidenceSummary(
  entityType: EvidenceEntityType,
  entityId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<EvidenceSummary> {
  return client.getEvidenceSummary(entityType, entityId, signal);
}

export function submitEvidenceReview(
  evidenceId: string,
  payload: EvidenceReviewRequest,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<EvidenceDetail> {
  return client.reviewEvidence(evidenceId, payload, signal);
}

export function fetchExtractionRuns(
  proteinId: string,
  limit = 20,
  offset = 0,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PaginatedResponse<ExtractionRun>> {
  return client.listExtractionRuns(proteinId, limit, offset, signal);
}

export function fetchPublicationFullText(
  publicationId: string,
  options?: { version?: number | null; sectionType?: string | null },
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PublicationFullTextVersion> {
  return client.getPublicationFullText(publicationId, options, signal);
}
