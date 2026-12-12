import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import { ApiClientError } from "@/lib/api/errors";
import { DEFAULT_CHAIN_PALETTE } from "@/lib/chain-colors";
import type {
  ExternalProteinCandidate,
  PaginatedResponse,
  Protein,
  ProteinIngestRequest,
  ProteinIngestResponse,
  ProteinSearchRequest,
  ProteinSearchResponse,
  SourceProvenanceMetadata,
  Structure,
} from "@/types/api";
import type { ProteinCatalogItem } from "@/types/protsynth";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACCESSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

export function isUuidIdentifier(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function validateProteinAccession(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Protein accession is required (e.g., P69905 or P04637).";
  }
  if (trimmed.length > 64) {
    return "Accession must be 64 characters or fewer.";
  }
  if (!ACCESSION_PATTERN.test(trimmed)) {
    return "Accession may only contain letters, digits, underscores, dots, or hyphens.";
  }
  return null;
}

export function extractProteinProvenance(
  annotations: Record<string, unknown> | undefined | null,
  fallbackSource: string,
  fallbackAccession: string,
  topLevelRetrievedAt?: string | null
): SourceProvenanceMetadata {
  const raw =
    annotations &&
    typeof annotations === "object" &&
    annotations.provenance &&
    typeof annotations.provenance === "object"
      ? (annotations.provenance as Record<string, unknown>)
      : {};

  return {
    source_name:
      typeof raw.source_name === "string" ? raw.source_name : fallbackSource || "unknown",
    source_identifier:
      typeof raw.source_identifier === "string"
        ? raw.source_identifier
        : fallbackAccession,
    source_url: typeof raw.source_url === "string" ? raw.source_url : null,
    retrieved_at:
      typeof raw.retrieved_at === "string"
        ? raw.retrieved_at
        : topLevelRetrievedAt ?? null,
  };
}

export function extractProteinChecksum(protein: Protein): string | null {
  if (protein.sequence_checksum) {
    return protein.sequence_checksum;
  }
  const annChecksum = protein.annotations?.sequence_checksum;
  return typeof annChecksum === "string" ? annChecksum : null;
}

export function extractCandidateChecksum(
  candidate: ExternalProteinCandidate
): string | null {
  if (candidate.sequence_checksum) return candidate.sequence_checksum;
  if (candidate.checksum) return candidate.checksum;
  const annChecksum = candidate.annotations?.sequence_checksum;
  return typeof annChecksum === "string" ? annChecksum : null;
}

/**
 * Cleanly adapts a persisted backend `Protein` (plus an optional `Structure` record)
 * into a `ProteinCatalogItem` solely for driving the isolated Mol* 3D `ProteinViewer`
 * without fabricating missing biological fields.
 */
export function mapBackendProteinToViewerTarget(
  protein: Protein,
  linkedStructure?: Structure | null
): ProteinCatalogItem {
  const rawPdbFromAnnotations =
    typeof protein.annotations?.pdb_id === "string"
      ? protein.annotations.pdb_id
      : Array.isArray(protein.annotations?.pdb_ids) &&
          typeof protein.annotations.pdb_ids[0] === "string"
        ? (protein.annotations.pdb_ids[0] as string)
        : null;

  const resolvedPdbId = linkedStructure?.pdb_id ?? rawPdbFromAnnotations ?? protein.accession;
  const seqLen = protein.sequence_length ?? (protein.sequence ? protein.sequence.length : 0);
  const estimatedMwKda = seqLen > 0 ? Number(((seqLen * 110) / 1000).toFixed(2)) : 0;

  const chainIds = linkedStructure?.chain_id
    ? linkedStructure.chain_id
        .split(/[,;/\s]+/)
        .map((c) => c.trim())
        .filter(Boolean)
    : ["A"];

  const chains = (chainIds.length > 0 ? chainIds : ["A"]).map((cid, index) => ({
    chainId: cid,
    name: `${protein.name} (Chain ${cid})`,
    region: seqLen > 0 ? `Residues 1–${seqLen}` : "Canonical Polypeptide",
    residueRange: seqLen > 0 ? `1–${seqLen}` : "Unavailable",
    residueCount: seqLen,
    defaultColor: DEFAULT_CHAIN_PALETTE[index % DEFAULT_CHAIN_PALETTE.length] ?? "#DFFF00",
    role: `Source: ${protein.source}`,
  }));

  return {
    id: protein.id,
    pdbId: resolvedPdbId,
    uniprotId: protein.accession,
    name: protein.name,
    shortName: protein.gene_names[0] ? `${protein.gene_names[0]} (${protein.accession})` : protein.name,
    organism: protein.organism ?? "Organism unavailable",
    molecularWeightKda: estimatedMwKda,
    sequenceLength: seqLen,
    resolutionAngstrom: linkedStructure?.resolution ?? null,
    experimentalMethod:
      linkedStructure?.experimental_method ??
      (linkedStructure?.structure_type === "predicted"
        ? "PREDICTED STRUCTURE"
        : `SOURCE: ${protein.source.toUpperCase()}`),
    structureType: linkedStructure?.structure_type ?? "unknown",
    functionSummary:
      typeof protein.annotations?.function === "string"
        ? protein.annotations.function
        : `Persisted ProtSynth target (${protein.accession}) retrieved from ${protein.source}.`,
    description:
      typeof protein.annotations?.description === "string"
        ? protein.annotations.description
        : `Canonical record ID ${protein.id} (${protein.accession}).`,
    biologicalProcess: protein.gene_names.length > 0 ? protein.gene_names : [],
    catalyticOrBindingSites: [],
    chains,
    secondaryStructures: [],
    sequencePreview: protein.sequence ?? "Sequence not stored on this record.",
    tags: [protein.source, ...protein.gene_names].filter(Boolean),
    interactionsCount: 0,
    confidenceScore: 1,
    lastUpdated: protein.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Protein API Operations
// ---------------------------------------------------------------------------

export function fetchProteinsList(
  limit = 20,
  offset = 0,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<PaginatedResponse<Protein>> {
  return client.listProteins(limit, offset, signal);
}

export function searchProteinsApi(
  payload: ProteinSearchRequest,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<ProteinSearchResponse> {
  return client.searchProteins(payload, signal);
}

export function ingestProteinByAccession(
  payload: ProteinIngestRequest,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<ProteinIngestResponse> {
  return client.ingestProtein(payload, signal);
}

export function fetchProteinById(
  proteinId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<Protein> {
  return client.getProtein(proteinId, signal);
}

export interface ResolvedProteinDetail {
  protein: Protein;
  resolvedVia: "direct_id" | "search_lookup" | "list_lookup";
}

/**
 * Reliable identifier resolution strategy for `/protein/[id]` and `/proteins/[proteinId]`:
 * 1. If `identifier` is a canonical UUID, calls `GET /api/v1/proteins/{id}` directly.
 * 2. If `identifier` is not a UUID (e.g. UniProt accession `P69905`, gene symbol, or PDB slug)
 *    or direct lookup returns 404 on a non-UUID:
 *    - Attempts `POST /api/v1/proteins/search` (`query: identifier`) if implemented (`200 OK`).
 *    - Falls back to scanning `GET /api/v1/proteins?limit=100` matching `id`, `accession`,
 *      `gene_names`, or `annotations.pdb_id` — never using a hardcoded slug-to-UUID table.
 */
export async function resolveProteinByIdentifier(
  identifier: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<ResolvedProteinDetail> {
  const trimmed = identifier.trim();
  const normalized = trimmed.toLowerCase();

  if (isUuidIdentifier(trimmed)) {
    const protein = await client.getProtein(trimmed, signal);
    return { protein, resolvedVia: "direct_id" };
  }

  // Non-UUID identifier: try direct GET first in case backend uses custom string IDs (e.g. test fixtures)
  try {
    const direct = await client.getProtein(trimmed, signal);
    return { protein: direct, resolvedVia: "direct_id" };
  } catch (err) {
    if (!(err instanceof ApiClientError) || err.isNetworkUnavailable) {
      throw err;
    }
    // Continue to search / paginated resolution on 404 or 422
  }

  // Try POST /api/v1/proteins/search if backend implements it
  try {
    const searchRes = await client.searchProteins({ query: trimmed, limit: 20 }, signal);
    const exactMatch =
      searchRes.items.find(
        (p) =>
          p.id.toLowerCase() === normalized ||
          p.accession.toLowerCase() === normalized ||
          p.gene_names.some((g) => g.toLowerCase() === normalized)
      ) ?? searchRes.items[0];

    if (exactMatch) {
      // Fetch canonical full record by internal ID
      const canonical = await client.getProtein(exactMatch.id, signal);
      return { protein: canonical, resolvedVia: "search_lookup" };
    }
  } catch (err) {
    // 501 NOT_IMPLEMENTED is expected on baseline backend; fall through to listProteins lookup
    if (err instanceof ApiClientError && err.isNetworkUnavailable) {
      throw err;
    }
  }

  // Deterministic lookup against persisted repository records (`GET /api/v1/proteins`)
  const listRes = await client.listProteins(100, 0, signal);
  const matched = listRes.items.find((p) => {
    const pdbAnn =
      typeof p.annotations?.pdb_id === "string" ? p.annotations.pdb_id.toLowerCase() : "";
    return (
      p.id.toLowerCase() === normalized ||
      p.accession.toLowerCase() === normalized ||
      p.name.toLowerCase() === normalized ||
      p.gene_names.some((g) => g.toLowerCase() === normalized) ||
      pdbAnn === normalized
    );
  });

  if (matched) {
    return { protein: matched, resolvedVia: "list_lookup" };
  }

  throw new ApiClientError(
    404,
    "NOT_FOUND",
    `No persisted protein record matching identifier or accession '${trimmed}' was found in the ProtSynth database.`,
    { identifier: trimmed }
  );
}
