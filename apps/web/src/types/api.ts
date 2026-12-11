/**
 * Shared API contract types aligned with `packages/contracts/openapi/openapi.json`
 * and backend Pydantic schemas (`services/api/app/schemas/`).
 *
 * Additive optional fields from the Evidence Engine & P2/P3 scientific schemas are
 * typed explicitly (`?: ... | null`) so both baseline and extended backend deployments
 * deserialize cleanly under TypeScript strict mode.
 */

export type VerificationStatus = "unverified" | "verified" | "rejected" | "disputed";
export type StructureType = "experimental" | "predicted" | "unknown";
export type DossierStatus = "open" | "closed";
export type MappingStatus = "verified" | "partial" | "unresolved";
export type CoordinateSystem =
  | "uniprot_canonical"
  | "construct_relative"
  | "pdb_author"
  | "pdb_label";

export interface ApiErrorDetail {
  code: string;
  message: string;
  details: Record<string, unknown>;
  request_id?: string | null;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
}

export interface ValidationErrorItem {
  loc: (string | number)[];
  msg: string;
  type: string;
}

export interface HttpValidationErrorResponse {
  detail?: ValidationErrorItem[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
}

export interface ReadinessResponse {
  status: string;
  database: string;
  ai_provider: string;
}

export interface SourceProvenanceMetadata {
  source_name?: string | null;
  source_identifier?: string | null;
  source_url?: string | null;
  retrieved_at?: string | null;
  [key: string]: unknown;
}

export interface Protein {
  id: string;
  accession: string;
  name: string;
  organism: string | null;
  sequence: string | null;
  sequence_length: number | null;
  gene_names: string[];
  annotations: Record<string, unknown>;
  source: string;
  sequence_checksum?: string | null;
  retrieved_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProteinSearchRequest {
  query: string;
  organism?: string | null;
  limit?: number;
  offset?: number;
}

/**
 * External candidate entry returned when federated search (`POST /api/v1/proteins/search`)
 * includes unpersisted upstream candidates (e.g., UniProtKB entries awaiting ingestion).
 */
export interface ExternalProteinCandidate {
  accession: string;
  name: string;
  organism?: string | null;
  source?: string | null;
  gene_names?: string[];
  sequence_length?: number | null;
  sequence_checksum?: string | null;
  checksum?: string | null;
  provenance?: SourceProvenanceMetadata | null;
  annotations?: Record<string, unknown>;
}

/**
 * Search response aligned with `PaginatedResponse[ProteinRead]` while supporting
 * optional `external_candidates` when returned by federated search endpoints.
 */
export interface ProteinSearchResponse extends PaginatedResponse<Protein> {
  external_candidates?: ExternalProteinCandidate[];
}

export interface ProteinIngestRequest {
  accession: string;
}

/**
 * Aligned with backend `IngestionResult` (`services/api/app/modules/proteins/service.py`)
 * or `ProteinRead` when an ingestion endpoint returns the persisted record directly.
 */
export interface ProteinIngestResponse {
  accession: string;
  protein_id?: string;
  id?: string;
  created?: boolean;
  updated?: boolean;
  snapshot_id?: string | null;
  snapshot_created?: boolean;
  content_hash?: string | null;
  sequence_checksum?: string | null;
  retrieved_at?: string | null;
  protein?: Protein | null;
}

export interface Dossier {
  id: string;
  protein_id: string;
  research_question: string;
  status: DossierStatus;
  created_at: string;
  updated_at: string;
}

export interface DossierCreateRequest {
  protein_id: string;
  research_question: string;
  status?: DossierStatus;
}

export interface DossierEvidenceLink {
  id: string;
  dossier_id: string;
  evidence_id: string;
  created_at: string;
}

export interface Construct {
  id: string;
  protein_id: string;
  construct_name: string;
  sequence: string | null;
  start_residue: number | null;
  end_residue: number | null;
  mutations: string[];
  tags: string[];
  expression_host: string | null;
  experimental_conditions: Record<string, unknown>;
  reported_outcome: string | null;
  source_publication_id: string | null;
  coordinate_system?: CoordinateSystem | string | null;
  reference_sequence_checksum?: string | null;
  mapping_status?: MappingStatus | string | null;
  provenance?: Record<string, unknown> | null;
  created_at: string;
}

export interface Structure {
  id: string;
  protein_id: string;
  construct_id: string | null;
  pdb_id: string | null;
  structure_type: StructureType;
  experimental_method: string | null;
  resolution: number | null;
  source: string;
  chain_id: string | null;
  sequence_coverage: number | null;
  structure_url: string | null;
  provenance?: Record<string, unknown> | null;
}

export interface Evidence {
  id: string;
  entity_type: string;
  entity_id: string;
  publication_id: string | null;
  evidence_type: string;
  extracted_claim: string;
  source_excerpt: string | null;
  confidence: number | null;
  verification_status: VerificationStatus;
  provenance: Record<string, unknown>;
}
