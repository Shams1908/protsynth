"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Database,
  DownloadCloud,
  Globe,
  X,
} from "lucide-react";

import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import {
  extractCandidateChecksum,
  extractProteinChecksum,
  extractProteinProvenance,
} from "@/features/proteins/api/protein-api";
import type { ApiClientError } from "@/lib/api/errors";
import type { ExternalProteinCandidate, Protein } from "@/types/api";

interface SearchResultsPanelProps {
  query: string | null;
  internalMatches: Protein[];
  externalCandidates: ExternalProteinCandidate[];
  isSearching: boolean;
  searchError: ApiClientError | null;
  ingestingAccession?: string | null;
  onIngestCandidate?: (accession: string) => void;
  onRetry?: () => void;
  onClear?: () => void;
}

/**
 * Displays backend search results from `POST /api/v1/proteins/search` with strict
 * separation between:
 * 1. Internal Protein Matches (already persisted in ProtSynth DB, linked by canonical UUID)
 * 2. External Candidates (unpersisted upstream entries such as UniProtKB, with provenance & Ingest action)
 */
export function SearchResultsPanel({
  query,
  internalMatches,
  externalCandidates,
  isSearching,
  searchError,
  ingestingAccession = null,
  onIngestCandidate,
  onRetry,
  onClear,
}: SearchResultsPanelProps) {
  if (!query && !isSearching && !searchError) {
    return null;
  }

  return (
    <section
      aria-label="Protein Search Results"
      className="ps-panel space-y-4 rounded p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#1E2127] pb-3">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#DFFF00]">
            POST /api/v1/proteins/search
          </span>
          <h2 className="text-sm font-semibold text-white">
            Search Results {query ? `for "${query}"` : ""}
          </h2>
        </div>

        {onClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search results"
            className="inline-flex items-center gap-1 rounded border border-[#272A30] bg-[#101010] px-2 py-1 font-mono text-[10px] text-zinc-400 hover:border-zinc-500 hover:text-white"
          >
            <X className="h-3 w-3" />
            <span>Close</span>
          </button>
        )}
      </div>

      {isSearching && <LoadingSkeleton rows={2} />}

      {!isSearching && searchError && (
        <div className="space-y-3">
          <ErrorState
            title={
              searchError.isNotImplemented
                ? "Search Endpoint Not Yet Enabled (HTTP 501)"
                : searchError.isNetworkUnavailable
                  ? "Backend Connection Unavailable"
                  : `Search Failed (${searchError.code})`
            }
            message={searchError.message}
          />
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3.5 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
            >
              Retry Search
            </button>
          )}
        </div>
      )}

      {!isSearching &&
        !searchError &&
        internalMatches.length === 0 &&
        externalCandidates.length === 0 && (
          <div className="rounded border border-dashed border-[#2A2D35] bg-[#0B0B0B] px-4 py-6 text-center">
            <p className="text-xs font-semibold text-zinc-200">
              No matching proteins returned
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">
              Neither internal database records nor external candidates matched{" "}
              <span className="font-mono text-zinc-200">{query}</span>.
            </p>
          </div>
        )}

      {!isSearching && !searchError && (
        <div className="space-y-5">
          {/* 1. INTERNAL DATABASE RECORDS */}
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-3.5 w-3.5 text-[#DFFF00]" aria-hidden="true" />
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  Internal Protein Matches ({internalMatches.length})
                </h3>
              </div>
              <span className="rounded border border-emerald-500/35 bg-emerald-950/40 px-2 py-0.5 font-mono text-[9px] uppercase text-emerald-300">
                Persisted in ProtSynth DB
              </span>
            </div>

            {internalMatches.length === 0 ? (
              <p className="mt-2 rounded border border-[#1E2127] bg-[#0B0B0B] px-3 py-2.5 text-xs text-zinc-500">
                No matching records currently stored in the local ProtSynth database.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {internalMatches.map((protein) => {
                  const prov = extractProteinProvenance(
                    protein.annotations,
                    protein.source,
                    protein.accession,
                    protein.retrieved_at
                  );
                  const checksum = extractProteinChecksum(protein);

                  return (
                    <li
                      key={protein.id}
                      className="flex flex-col justify-between gap-3 rounded border border-[#22252C] bg-[#0B0B0B] p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">
                            {protein.name}
                          </span>
                          <span className="rounded border border-[#DFFF00]/40 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DFFF00]">
                            {protein.accession}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Ingested ({prov.source_name})</span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-zinc-400">
                          <span>Organism: {protein.organism ?? "Unavailable"}</span>
                          <span>
                            Length:{" "}
                            {protein.sequence_length !== null
                              ? `${protein.sequence_length} aa`
                              : "Unavailable"}
                          </span>
                          {checksum && (
                            <span title={checksum}>
                              Checksum: {checksum.slice(0, 12)}…
                            </span>
                          )}
                          {prov.retrieved_at && (
                            <span>Retrieved: {prov.retrieved_at}</span>
                          )}
                        </div>
                      </div>

                      <Link
                        href={`/protein/${encodeURIComponent(protein.id)}`}
                        className="inline-flex shrink-0 items-center gap-1 self-end rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-[11px] font-medium text-[#DFFF00] transition-colors hover:bg-[#DFFF00] hover:text-[#050505] sm:self-center"
                      >
                        <span>Open Details</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* 2. EXTERNAL CANDIDATES (SEPARATED STRICTLY FROM PERSISTED RECORDS) */}
          <div className="border-t border-[#1D2026] pt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-[#00E5FF]" aria-hidden="true" />
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  External Candidates ({externalCandidates.length})
                </h3>
              </div>
              <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[9px] uppercase text-[#00E5FF]">
                Requires Ingestion
              </span>
            </div>

            {externalCandidates.length === 0 ? (
              <p className="mt-2 rounded border border-[#1E2127] bg-[#0B0B0B] px-3 py-2.5 text-xs text-zinc-500">
                No unpersisted external candidates returned in this search response.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {externalCandidates.map((cand) => {
                  const checksum = extractCandidateChecksum(cand);
                  const sourceDb =
                    cand.provenance?.source_name ?? cand.source ?? "external";
                  const retrievedAt = cand.provenance?.retrieved_at ?? null;
                  const sourceUrl = cand.provenance?.source_url ?? null;
                  const isBusy = ingestingAccession === cand.accession;

                  return (
                    <li
                      key={`${sourceDb}-${cand.accession}`}
                      className="flex flex-col justify-between gap-3 rounded border border-[#252A34] bg-[#0C0E12] p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">
                            {cand.name || cand.accession}
                          </span>
                          <span className="rounded border border-[#00E5FF]/40 bg-[#00E5FF]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#00E5FF]">
                            {cand.accession}
                          </span>
                          <span className="rounded border border-amber-400/35 bg-amber-950/40 px-1.5 py-0.5 font-mono text-[9px] uppercase text-amber-300">
                            External Candidate • {sourceDb}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-zinc-400">
                          <span>Source DB: {sourceDb}</span>
                          <span>Organism: {cand.organism ?? "Unavailable"}</span>
                          <span>
                            Checksum:{" "}
                            {checksum ? `${checksum.slice(0, 12)}…` : "Unavailable"}
                          </span>
                          {retrievedAt && <span>Retrieved: {retrievedAt}</span>}
                          {sourceUrl && (
                            <span className="truncate max-w-[200px]" title={sourceUrl}>
                              URL: {sourceUrl}
                            </span>
                          )}
                        </div>
                      </div>

                      {onIngestCandidate ? (
                        <button
                          type="button"
                          disabled={Boolean(ingestingAccession)}
                          onClick={() => onIngestCandidate(cand.accession)}
                          className="inline-flex shrink-0 items-center gap-1.5 self-end rounded border border-[#00E5FF] bg-[#00E5FF]/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#00E5FF] transition-colors hover:bg-[#00E5FF] hover:text-[#050505] disabled:opacity-50 sm:self-center"
                        >
                          <DownloadCloud className="h-3.5 w-3.5" />
                          <span>{isBusy ? "Ingesting..." : "Ingest Record"}</span>
                        </button>
                      ) : (
                        <Link
                          href={`/explore?ingest=${encodeURIComponent(cand.accession)}`}
                          className="inline-flex shrink-0 items-center gap-1.5 self-end rounded border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-3 py-1.5 font-mono text-[11px] font-medium text-[#00E5FF] hover:bg-[#00E5FF] hover:text-[#050505] sm:self-center"
                        >
                          <DownloadCloud className="h-3.5 w-3.5" />
                          <span>Ingest in Explore</span>
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
