/**
 * Shared API contract types aligned with packages/contracts/openapi/openapi.json.
 * Do not diverge from backend Pydantic schemas.
 */

export type VerificationStatus = "unverified" | "verified" | "rejected" | "disputed";
export type StructureType = "experimental" | "predicted" | "unknown";

export interface ApiErrorDetail {
  code: string;
  message: string;
  details: Record<string, unknown>;
  request_id?: string | null;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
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
  created_at: string;
  updated_at: string;
}

export interface ProteinSearchRequest {
  query: string;
  organism?: string | null;
  limit?: number;
  offset?: number;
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
