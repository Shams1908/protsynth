/**
 * Shared API contract types aligned with `packages/contracts/openapi/openapi.json`
 * and the backend Pydantic schemas in `services/api/app/schemas/`.
 *
 * These types are the single source of truth for the frontend data layer. They
 * intentionally model nullable database columns as `| null` (rather than optional)
 * because the FastAPI responses always serialize the key. Optional `?` fields are
 * only used for genuinely additive/backward-compatible extensions.
 */

// ---------------------------------------------------------------------------
// Shared enums
// ---------------------------------------------------------------------------
export type VerificationStatus = "unverified" | "verified" | "rejected" | "disputed";
export type StructureType = "experimental" | "predicted" | "unknown";
export type DossierStatus = "open" | "closed";
export type MappingStatus = "verified" | "partial" | "unresolved";
export type CoordinateSystem =
  | "uniprot_canonical"
  | "construct_relative"
  | "pdb_author"
  | "pdb_label";

// ---------------------------------------------------------------------------
// Envelopes
// ---------------------------------------------------------------------------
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

/** FastAPI's default 422 body shape (`detail: ValidationErrorItem[]`). */
export interface HttpValidationErrorResponse {
  detail?: ValidationErrorItem[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// System health & readiness
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Provenance
// ---------------------------------------------------------------------------
export interface SourceProvenanceMetadata {
  source_name?: string | null;
  source_identifier?: string | null;
  source_url?: string | null;
  retrieved_at?: string | null;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Proteins
// ---------------------------------------------------------------------------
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
  sequence_checksum: string | null;
  retrieved_at: string | null;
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
 * A non-persisted external (e.g. UniProtKB) search candidate.
 *
 * External matches have no internal ProtSynth UUID. They must never be treated
 * as persisted protein records, and the accession must not be used as a
 * substitute resource identifier.
 */
export interface ExternalProteinCandidate {
  source: string;
  accession: string;
  name: string;
  organism?: string | null;
  gene_names?: string[];
  sequence_length?: number | null;
  sequence_checksum?: string | null;
  checksum?: string | null;
  provenance?: SourceProvenanceMetadata | null;
  annotations?: Record<string, unknown>;
}

/** @deprecated Use {@link ExternalProteinCandidate}; retained for compatibility. */
export type ProteinSearchCandidate = ExternalProteinCandidate;

/**
 * Response from `POST /api/v1/proteins/search`: the persisted pagination envelope
 * (`items`/`total`/`limit`/`offset`) plus non-persisted `external_candidates`.
 */
export interface ProteinSearchResponse extends PaginatedResponse<Protein> {
  external_candidates: ExternalProteinCandidate[];
}

/** Whether an ingestion created, updated, or matched a persisted protein. */
export type IngestionStatus = "created" | "updated" | "unchanged";

export interface ProteinIngestRequest {
  accession: string;
}

export interface ProteinIngestResponse {
  protein_id: string;
  accession: string;
  status: IngestionStatus;
  snapshot_created: boolean;
  retrieved_at: string;
  // Tolerated additive shapes from alternate deployments.
  id?: string;
  created?: boolean;
  updated?: boolean;
  snapshot_id?: string | null;
  content_hash?: string | null;
  sequence_checksum?: string | null;
  protein?: Protein | null;
}

/** @deprecated Use {@link ProteinIngestRequest}. */
export type ProteinIngestionRequest = ProteinIngestRequest;
/** @deprecated Use {@link ProteinIngestResponse}. */
export type ProteinIngestionResponse = ProteinIngestResponse;

// ---------------------------------------------------------------------------
// Constructs & structures
// ---------------------------------------------------------------------------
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

/** Backend-mediated coordinate payload (`GET /structures/{id}/coordinates`). */
export interface StructureCoordinates {
  structure_id: string;
  protein_id: string;
  pdb_id: string;
  format: string;
  coordinates: string;
  source: string;
  source_url: string | null;
  retrieved_at: string;
  provenance: Record<string, unknown> | null;
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------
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
  extraction_run_id?: string | null;
  claim_category?: ClaimCategory | null;
  structured_payload?: Record<string, unknown> | null;
  corrected_payload?: Record<string, unknown> | null;
  assertion_mode?: AssertionMode;
  claim_fingerprint?: string | null;
  version?: number;
  source_count?: number;
  created_at?: string | null;
}

export interface EvidenceReviewHistoryEntry {
  id: string;
  entity_type: string;
  entity_id: string;
  reviewer: string;
  review_status: string;
  previous_status: string | null;
  record_type: string;
  review_notes: string | null;
  reviewed_at: string;
}

export interface EvidenceDetail extends Evidence {
  extraction_run: ExtractionRun | null;
  sources: EvidenceSource[];
  review_history: EvidenceReviewHistoryEntry[];
}

export interface EvidenceSummary {
  entity_type: string;
  entity_id: string;
  total: number;
  by_verification_status: Record<string, number>;
  by_claim_category: Record<string, number>;
}

/** Entity types the backend currently supports for evidence listing. */
export type EvidenceEntityType = "protein";

export interface EvidenceListParams {
  entity_type: EvidenceEntityType;
  entity_id: string;
  claim_category?: ClaimCategory | null;
  verification_status?: VerificationStatus | null;
  limit?: number;
  offset?: number;
}

// ---------------------------------------------------------------------------
// Dossiers
// ---------------------------------------------------------------------------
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

/** Append-only reference linking one evidence record into a dossier. */
export interface DossierEvidence {
  id: string;
  dossier_id: string;
  evidence_id: string;
  created_at: string;
}

/** @deprecated Use {@link DossierEvidence}. */
export type DossierEvidenceLink = DossierEvidence;

export interface DossierDetail extends Dossier {
  evidence: DossierEvidence[];
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
/** Persisted record counts returned by `GET /api/v1/dashboard/summary`. */
export interface DashboardCounts {
  proteins: number;
  dossiers: number;
  evidence: number;
  structures: number;
}

export interface DashboardSummary {
  counts: DashboardCounts;
  recent_window_days: number;
  recent_proteins: Protein[];
  recent_dossiers: Dossier[];
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------
export interface OrganismCount {
  organism: string | null;
  count: number;
}

export interface SourceCount {
  source: string;
  count: number;
}

export interface DossierStatusCount {
  status: string;
  count: number;
}

export interface VerificationStatusCount {
  verification_status: string;
  count: number;
}

export interface StructureTypeCount {
  structure_type: string;
  count: number;
}

export interface ProteinAnalytics {
  total: number;
  by_organism: OrganismCount[];
  by_source: SourceCount[];
}

export interface DossierAnalytics {
  total: number;
  by_status: DossierStatusCount[];
}

export interface EvidenceAnalytics {
  total: number;
  by_verification_status: VerificationStatusCount[];
}

export interface StructureAnalytics {
  total: number;
  by_type: StructureTypeCount[];
  by_source: SourceCount[];
}

/** Response from `GET /api/v1/analytics/overview`. Distributions only. */
export interface AnalyticsOverview {
  proteins: ProteinAnalytics;
  dossiers: DossierAnalytics;
  evidence: EvidenceAnalytics;
  structures: StructureAnalytics;
}

// ---------------------------------------------------------------------------
// BL-12: deterministic sequence comparison
// ---------------------------------------------------------------------------
export type SequenceDifferenceType = "substitution" | "insertion" | "deletion";

export interface SequenceDifference {
  type: SequenceDifferenceType;
  query_start: number | null;
  query_end: number | null;
  target_start: number | null;
  target_end: number | null;
  query_residues: string | null;
  target_residues: string | null;
  query_coordinate_system: CoordinateSystem | null;
  target_coordinate_system: CoordinateSystem | null;
}

export interface AlignmentBlock {
  query_start: number;
  query_end: number;
  target_start: number;
  target_end: number;
}

export interface AlignmentConfig {
  mode: "global";
  match_score: number;
  mismatch_score: number;
  open_gap_score: number;
  extend_gap_score: number;
}

export interface ComparisonInput {
  protein_id: string | null;
  accession: string | null;
  sequence_checksum: string | null;
  sequence_length: number | null;
  coordinate_system: CoordinateSystem | null;
}

export interface SequenceComparison {
  id: string;
  query: ComparisonInput;
  target: ComparisonInput;
  query_length: number;
  target_length: number;
  aligned_length: number;
  identity: number;
  coverage: number;
  differences: SequenceDifference[];
  alignment_blocks: AlignmentBlock[];
  aligned_query: string | null;
  aligned_target: string | null;
  method: string;
  algorithm: string;
  algorithm_version: string | null;
  alignment_config: Record<string, unknown>;
  provenance: Record<string, unknown>;
  created_at: string;
}

export interface SequenceComparisonRequest {
  query_protein_id?: string | null;
  target_protein_id?: string | null;
  query_sequence?: string | null;
  target_sequence?: string | null;
  query_coordinate_system?: CoordinateSystem | null;
  target_coordinate_system?: CoordinateSystem | null;
  alignment_config?: AlignmentConfig | null;
}

// ---------------------------------------------------------------------------
// Shared processing-run provenance (review + synthesis)
// ---------------------------------------------------------------------------
export interface ProcessingRun {
  id: string;
  dossier_id: string | null;
  run_type: string;
  status: "queued" | "running" | "completed" | "failed";
  retryable: boolean;
  retry_count: number;
  error_code: string | null;
  error_message: string | null;
  input_payload: Record<string, unknown> | null;
  output_payload: Record<string, unknown> | null;
  model_name: string | null;
  prompt_version: string | null;
  algorithm_version: string | null;
  latency_ms: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// BL-11: human review
// ---------------------------------------------------------------------------
export type ReviewStatus = "pending" | "approved" | "rejected" | "revised";
export type SupportStatus = "unassessed" | "supported" | "contradicted" | "insufficient";

export interface EvidenceCitation {
  evidence_id: string;
  quote: string;
}

export interface ResolvedCitation extends EvidenceCitation {
  evidence: Evidence | null;
}

export type ReviewRecordType = "decision" | "annotation";

export interface ReviewHistoryEntry {
  id: string;
  record_type: ReviewRecordType;
  reviewer: string;
  previous_status: ReviewStatus | null;
  review_status: ReviewStatus;
  review_notes: string | null;
  reviewed_at: string;
}

export interface ReviewItem {
  finding_id: string;
  dossier_id: string;
  protein_id: string | null;
  statement: string;
  revised_statement: string | null;
  finding_type: string;
  support_status: SupportStatus;
  review_status: ReviewStatus;
  version: number;
  citations: EvidenceCitation[];
  resolved_citations: ResolvedCitation[];
  missing_evidence_ids: string[];
  uncertainties: string[];
  run: ProcessingRun | null;
  created_at: string;
}

export interface ReviewDetail extends ReviewItem {
  history: ReviewHistoryEntry[];
}

export interface ReviewDecisionRequest {
  decision: Exclude<ReviewStatus, "pending">;
  reviewer?: string | null;
  notes?: string | null;
  revised_statement?: string | null;
  expected_version?: number | null;
}

// ---------------------------------------------------------------------------
// BL-09: evidence-grounded AI synthesis
// ---------------------------------------------------------------------------
export interface SynthesisFinding {
  finding_id: string | null;
  statement: string;
  finding_type: string;
  citations: EvidenceCitation[];
  uncertainties: string[];
  support_status: SupportStatus;
}

export interface Synthesis {
  id: string;
  dossier_id: string | null;
  protein_id: string | null;
  research_question: string;
  status: string;
  provider: string | null;
  model: string | null;
  prompt_version: string | null;
  synthesis_version: string | null;
  summary: string | null;
  findings: SynthesisFinding[];
  cited_evidence_ids: string[];
  evidence_ids_used: string[];
  uncertainties: string[];
  limitations: string[];
  missing_evidence: string[];
  suggested_follow_ups: string[];
  error_code: string | null;
  error_message: string | null;
  review_required: boolean;
  superseded_by: string | null;
  created_at: string;
}

export interface SynthesisRequest {
  research_question: string;
  protein_id?: string | null;
  dossier_id?: string | null;
  submitted_by?: string | null;
}

// ---------------------------------------------------------------------------
// BL-13: batch processing
// ---------------------------------------------------------------------------
export type BatchJobStatus =
  | "queued"
  | "running"
  | "completed"
  | "completed_with_errors"
  | "failed"
  | "cancelled";

export type BatchItemStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "skipped"
  | "cancelled";

export interface BatchItem {
  id: string;
  sequence_index: number;
  item_key: string;
  status: BatchItemStatus;
  attempts: number;
  retryable: boolean;
  input_payload: Record<string, unknown> | null;
  result_payload: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface BatchJob {
  id: string;
  job_type: string;
  status: BatchJobStatus;
  total_items: number;
  completed_items: number;
  failed_items: number;
  skipped_items: number;
  progress: number;
  cancel_requested: boolean;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface BatchJobDetail extends BatchJob {
  items: BatchItem[];
}

export interface BatchCreateRequest {
  job_type?: "protein_ingestion";
  items: { accession: string }[];
  idempotency_key?: string | null;
  submitted_by?: string | null;
}

// ---------------------------------------------------------------------------
// Literature discovery, heuristic relevance & full-text (LIT-1 & LIT-2)
// ---------------------------------------------------------------------------
export type RelevanceTier = "unassessed" | "low" | "medium" | "high";
export type FullTextOutcome =
  | "succeeded"
  | "unchanged"
  | "unavailable_no_pmcid"
  | "restricted_not_oa"
  | "unavailable_upstream"
  | "oversized_payload"
  | "parse_failed"
  | "fetch_failed_retryable";

export interface RelevanceSignal {
  signal_type: string;
  field: string;
  matched_token: string;
  weight: number;
  polarity: "positive" | "negative" | "ambiguous" | "diagnostic";
  note: string;
}

export interface Publication {
  id: string;
  external_id: string;
  title: string;
  authors: string[];
  journal: string | null;
  publication_date: string | null;
  doi: string | null;
  abstract: string | null;
  source_url: string | null;
  pmcid: string | null;
  is_open_access: boolean | null;
  in_epmc: boolean | null;
  keywords: string[];
}

export interface ProteinPublication extends Publication {
  protein_id: string;
  publication_id: string;
  source_name: string;
  query_text: string;
  source_snapshot_id: string | null;
  retrieved_at: string;
  candidate_status: "candidate_publication";
  relevance_tier: RelevanceTier;
  relevance_score: number | null;
  relevance_signals: RelevanceSignal[] | null;
  relevance_rule_version: string | null;
  relevance_assessed_at: string | null;
  scoring_method: "deterministic_heuristic";
  is_scientifically_validated: false;
  latest_full_text_version_number: number | null;
  latest_retrieval_outcome: FullTextOutcome | null;
}

export interface LiteratureSearchRequest {
  protein_id: string;
  additional_terms?: string[];
  include_organism?: boolean;
  page_size?: number;
  cursor_mark?: string;
}

export interface LiteratureSearchResponse {
  protein_id: string;
  source: string;
  query_text: string;
  source_snapshot_id: string;
  retrieved_at: string;
  hit_count: number;
  next_cursor_mark: string | null;
  created_publications: number;
  linked_publications: number;
  candidate_status: "candidate_publication";
  items: Publication[];
}

export interface RelevanceAssessmentRequest {
  force?: boolean;
}

export interface RelevanceAssessmentResponse {
  protein_id: string;
  rule_version: string;
  scoring_method: "deterministic_heuristic";
  is_scientifically_validated: false;
  assessed_count: number;
  skipped_count: number;
  items: ProteinPublication[];
}

export interface PublicationSection {
  id: string;
  full_text_version_id: string;
  parent_section_id: string | null;
  section_index: number;
  section_path: string;
  heading: string | null;
  section_type: string;
}

export interface PublicationParagraph {
  id: string;
  full_text_version_id: string;
  section_id: string;
  section_paragraph_index: number;
  document_paragraph_index: number;
  paragraph_key: string;
  text: string;
  char_start: number;
  char_end: number;
  xref_rids: string[];
}

export interface PublicationFullTextVersionSummary {
  id: string;
  publication_id: string;
  version_number: number;
  source_snapshot_id: string;
  pmcid: string;
  source_name: string;
  content_hash: string;
  parser_version: string;
  license_url: string | null;
  license_text: string | null;
  copyright_statement: string | null;
  retrieved_at: string;
  created_at: string;
}

export interface PublicationFullTextVersion extends PublicationFullTextVersionSummary {
  tables: Record<string, unknown>[];
  figures: Record<string, unknown>[];
  references: Record<string, unknown>[];
  sections: PublicationSection[];
  paragraphs: PublicationParagraph[];
}

export interface FullTextAttempt {
  id: string;
  publication_id: string;
  pmcid: string | null;
  source_name: string;
  outcome: FullTextOutcome;
  is_permanent: boolean;
  source_snapshot_id: string | null;
  full_text_version_id: string | null;
  error_code: string | null;
  error_message: string | null;
  attempted_at: string;
}

export interface FullTextRetrievalRequest {
  force?: boolean;
}

export interface FullTextRetrievalResponse {
  attempt: FullTextAttempt | null;
  version: PublicationFullTextVersion | null;
  used_cached_version: boolean;
}

export interface FullTextHistory {
  publication_id: string;
  versions: PublicationFullTextVersionSummary[];
  attempts: FullTextAttempt[];
}

// ---------------------------------------------------------------------------
// Structured experimental evidence extraction & review (LIT-3B)
// ---------------------------------------------------------------------------
export type ClaimCategory =
  | "construct"
  | "mutation"
  | "expression_host"
  | "experimental_condition"
  | "other";
export type AssertionMode = "explicit" | "inferred";
export type ExtractionRunStatus = "queued" | "running" | "completed" | "failed";
export type ExtractorType = "deterministic_rule";
export type EvidenceReviewDecision = "verified" | "rejected" | "disputed";

export interface EvidenceSource {
  id: string;
  evidence_id: string;
  extraction_run_id: string | null;
  publication_id: string;
  full_text_version_id: string;
  paragraph_id: string;
  source_snapshot_id: string;
  quote_text: string;
  quote_char_start: number;
  quote_char_end: number;
  paragraph_text: string | null;
  paragraph_key: string | null;
  section_path: string | null;
  section_type: string | null;
  section_heading: string | null;
  created_at: string;
}

export interface ExtractionRun {
  id: string;
  protein_id: string;
  publication_id: string;
  full_text_version_id: string;
  status: ExtractionRunStatus;
  extractor_type: ExtractorType;
  extractor_version: string;
  model_name: string | null;
  prompt_version: string | null;
  selected_section_types: string[];
  input_paragraph_count: number;
  claims_created: number;
  claims_reused: number;
  error_code: string | null;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export interface ExtractEvidenceRequest {
  full_text_version_number?: number | null;
  selected_section_types?: string[];
  force?: boolean;
}

export interface ExtractEvidenceResponse {
  run: ExtractionRun;
  claims_created: number;
  claims_reused: number;
  sources_attached: number;
  items: Evidence[];
}

export interface EvidenceReviewRequest {
  expected_version: number;
  decision?: EvidenceReviewDecision | null;
  reviewer?: string | null;
  notes?: string | null;
  corrected_payload?: Record<string, unknown> | null;
}
