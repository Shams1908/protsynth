"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Database, RefreshCw, Search } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import {
  extractProteinChecksum,
  extractProteinProvenance,
} from "@/features/proteins/api/protein-api";
import { ProteinIngestPanel } from "@/features/proteins/components/ProteinIngestPanel";
import { SearchResultsPanel } from "@/features/proteins/components/SearchResultsPanel";
import {
  useProteinIngestion,
  useProteinSearch,
} from "@/features/proteins/hooks/useProteinSearch";
import { useProteins } from "@/features/proteins/hooks/useProteins";

export default function ExplorePage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [organismFilter, setOrganismFilter] = useState("");
  const [activeCandidateAccession, setActiveCandidateAccession] = useState<string | null>(
    null
  );

  const {
    proteins,
    total,
    isLoading: isListingLoading,
    error: listingError,
    refresh: refreshProteins,
  } = useProteins({ limit: 50, offset: 0 });

  const {
    internalMatches,
    externalCandidates,
    lastQuery,
    isSearching,
    searchError,
    executeSearch,
    clearSearch,
  } = useProteinSearch();

  const {
    isIngesting,
    validationError,
    ingestError,
    lastResult,
    ingest,
  } = useProteinIngestion();

  const handleSearchSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    await executeSearch({
      query: searchQuery.trim(),
      organism: organismFilter.trim() || null,
      limit: 20,
      offset: 0,
    });
  };

  const handleRetrySearch = () => {
    if (!lastQuery) return;
    void executeSearch({
      query: lastQuery,
      organism: organismFilter.trim() || null,
      limit: 20,
      offset: 0,
    });
  };

  const handleIngest = async (accession: string) => {    setActiveCandidateAccession(accession);
    const res = await ingest(accession);
    setActiveCandidateAccession(null);

    if (res) {
      await refreshProteins();
      const targetId = res.protein_id ?? res.id ?? res.protein?.id;
      if (targetId) {
        router.push(`/protein/${encodeURIComponent(targetId)}`);
      }
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-[#1E2127] pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
            Target Registry • Live Backend Integration
          </span>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Explore & Ingest Proteins
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Search internal database records and external UniProt candidates, inspect provenance checksums, and trigger accession ingestion.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dossiers"
            className="rounded border border-[#282B33] bg-[#101010] px-3 py-1.5 font-mono text-xs text-zinc-300 hover:border-[#DFFF00]/45 hover:text-[#DFFF00]"
          >
            Research Dossiers
          </Link>
          <button
            type="button"
            onClick={() => void refreshProteins()}
            disabled={isListingLoading}
            className="inline-flex items-center gap-1.5 rounded border border-[#282B33] bg-[#101010] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isListingLoading ? "animate-spin" : ""}`} />
            <span>Refresh Registry</span>
          </button>
        </div>
      </header>

      {/* Federated Search Bar (`POST /api/v1/proteins/search`) */}
      <section className="ps-panel rounded p-5" aria-label="Federated Protein Search">
        <div className="mb-3">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#DFFF00]">
            POST /api/v1/proteins/search
          </span>
          <h2 className="text-sm font-semibold text-white">
            Federated Target Search
          </h2>
        </div>

        <form onSubmit={handleSearchSubmit} className="grid gap-2.5 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Query by accession (P69905), gene symbol (TP53), or protein name..."
              aria-label="Protein search query"
              className="h-10 w-full rounded border border-[#282B31] bg-[#0C0C0C] pl-10 pr-4 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="sm:col-span-4">
            <input
              type="text"
              value={organismFilter}
              onChange={(e) => setOrganismFilter(e.target.value)}
              placeholder="Optional organism filter (e.g. Homo sapiens)"
              aria-label="Organism filter"
              className="h-10 w-full rounded border border-[#282B31] bg-[#0C0C0C] px-3.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={isSearching || !searchQuery.trim()}
              className="flex h-10 w-full items-center justify-center rounded border border-[#DFFF00] bg-[#DFFF00] px-4 text-xs font-semibold text-[#050505] transition-colors hover:bg-[#EAFF4D] disabled:opacity-50 sm:text-sm"
            >
              {isSearching ? "Searching..." : "Search"}
            </button>
          </div>
        </form>
      </section>

      {/* Search Results (Internal DB Matches vs External Candidates with Provenance) */}
      <SearchResultsPanel
        query={lastQuery}
        internalMatches={internalMatches}
        externalCandidates={externalCandidates}
        isSearching={isSearching}
        searchError={searchError}
        ingestingAccession={isIngesting ? activeCandidateAccession : null}
        onIngestCandidate={(accession) => void handleIngest(accession)}
        onRetry={handleRetrySearch}
        onClear={clearSearch}
      />

      {/* Accession Ingestion Panel (`POST /api/v1/proteins/ingest`) */}
      <ProteinIngestPanel
        isIngesting={isIngesting}
        validationError={validationError}
        ingestError={ingestError}
        lastResult={lastResult}
        onSubmitAccession={handleIngest}
      />

      {/* Persisted Repository Proteins (`GET /api/v1/proteins`) */}
      <section className="space-y-4" aria-label="Persisted Repository Proteins">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#DFFF00]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">
              Persisted Repository Proteins ({total})
            </h2>
          </div>
          <span className="font-mono text-[11px] text-zinc-500">
            GET /api/v1/proteins
          </span>
        </div>

        {isListingLoading && <LoadingSkeleton rows={4} />}

        {!isListingLoading && listingError && (
          <div className="space-y-3">
            <ErrorState
              title={
                listingError.isNetworkUnavailable
                  ? "Unable to Connect to ProtSynth Backend"
                  : `Failed to Load Proteins (${listingError.code})`
              }
              message={listingError.message}
            />
            <button
              type="button"
              onClick={() => void refreshProteins()}
              className="rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3.5 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
            >
              Retry Request
            </button>
          </div>
        )}

        {!isListingLoading && !listingError && proteins.length === 0 && (
          <EmptyState
            badge="0 Persisted Records"
            title="No proteins stored in the ProtSynth database yet"
            description="Submit an accession above to ingest your first protein target from UniProtKB into PostgreSQL."
          />
        )}

        {!isListingLoading && !listingError && proteins.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {proteins.map((protein) => {
              const prov = extractProteinProvenance(
                protein.annotations,
                protein.source,
                protein.accession,
                protein.retrieved_at
              );
              const checksum = extractProteinChecksum(protein);

              return (
                <article
                  key={protein.id}
                  className="ps-panel ps-panel-hover flex flex-col justify-between rounded p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-xs font-bold text-[#DFFF00]">
                        {protein.accession}
                      </span>
                      <span className="font-mono text-[11px] uppercase text-[#00E5FF]">
                        {prov.source_name}
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-semibold text-white">
                      {protein.name}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
                      {protein.organism ?? "Organism unavailable"}
                    </p>

                    <dl className="mt-3 space-y-1 border-t border-[#1D2026] pt-2.5 font-mono text-[11px] text-zinc-400">
                      <div className="flex justify-between">
                        <dt className="text-zinc-500">Sequence Length</dt>
                        <dd className="text-zinc-200">
                          {protein.sequence_length !== null
                            ? `${protein.sequence_length} aa`
                            : "Unavailable"}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-zinc-500">Genes</dt>
                        <dd className="truncate max-w-[160px] text-zinc-200">
                          {protein.gene_names.length > 0
                            ? protein.gene_names.join(", ")
                            : "Unavailable"}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-zinc-500">Checksum</dt>
                        <dd className="text-zinc-300" title={checksum ?? undefined}>
                          {checksum ? `${checksum.slice(0, 12)}…` : "Unavailable"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-5 border-t border-[#1D2026] pt-3">
                    <Link
                      href={`/protein/${encodeURIComponent(protein.id)}`}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-[#2C3038] bg-[#15171C] py-2 font-mono text-xs font-medium text-zinc-100 transition-colors hover:border-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
                    >
                      <span>Open Target Detail</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
