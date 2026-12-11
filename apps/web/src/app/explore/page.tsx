"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, FlaskConical, RefreshCw, Search } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type {
  IngestionStatus,
  Protein,
  ProteinIngestionResponse,
  ProteinSearchCandidate,
} from "@/types/api";

const PAGE_SIZE = 20;
const DEBOUNCE_MS = 350;

const INGESTION_STATUS_LABEL: Record<IngestionStatus, string> = {
  created: "Created",
  updated: "Updated",
  unchanged: "Unchanged",
};

function formatCount(value: number | null): string {
  return value != null ? `${value} aa` : "Length n/a";
}

/**
 * Explore (`/explore`).
 *
 * Live protein search against `POST /api/v1/proteins/search`, plus explicit
 * accession ingestion via `POST /api/v1/proteins/ingest`.
 *
 * Persisted matches (which have an internal ProtSynth UUID) are shown
 * separately from non-persisted external UniProt candidates. Searching never
 * ingests; ingestion is always an explicit user action.
 */
export default function ExplorePage() {
  const [query, setQuery] = useState("");
  const [organism, setOrganism] = useState("");

  const [activeQuery, setActiveQuery] = useState("");
  const [activeOrganism, setActiveOrganism] = useState("");
  const [items, setItems] = useState<Protein[]>([]);
  const [externalCandidates, setExternalCandidates] = useState<ProteinSearchCandidate[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const [ingestAccession, setIngestAccession] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [ingestValidation, setIngestValidation] = useState<string | null>(null);
  const [ingestResult, setIngestResult] = useState<ProteinIngestionResponse | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);
  const ingestingRef = useRef(false);

  const cancelPendingSearch = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  const runSearch = useCallback(
    async (rawQuery: string, rawOrganism: string, nextOffset: number) => {
      const trimmedQuery = rawQuery.trim();
      const trimmedOrganism = rawOrganism.trim();

      if (!trimmedQuery) {
        requestSeq.current += 1;
        setActiveQuery("");
        setActiveOrganism("");
        setItems([]);
        setExternalCandidates([]);
        setTotal(0);
        setOffset(0);
        setHasSearched(false);
        setError(null);
        setLoading(false);
        return;
      }

      const seq = (requestSeq.current += 1);
      setActiveQuery(trimmedQuery);
      setActiveOrganism(trimmedOrganism);
      setOffset(nextOffset);
      setHasSearched(true);
      setLoading(true);
      setError(null);

      try {
        const response = await apiClient.searchProteins({
          query: trimmedQuery,
          organism: trimmedOrganism || undefined,
          limit: PAGE_SIZE,
          offset: nextOffset,
        });
        if (seq !== requestSeq.current) return;
        setItems(response.items);
        setExternalCandidates(response.external_candidates);
        setTotal(response.total);
      } catch (err) {
        if (seq !== requestSeq.current) return;
        setItems([]);
        setExternalCandidates([]);
        setTotal(0);
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Search failed. Check that the ProtSynth API is running."
        );
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    []
  );

  // Debounced live search while the researcher types.
  useEffect(() => {
    cancelPendingSearch();

    if (!query.trim()) {
      setActiveQuery("");
      setActiveOrganism("");
      setItems([]);
      setExternalCandidates([]);
      setTotal(0);
      setOffset(0);
      setHasSearched(false);
      setError(null);
      setLoading(false);
      return;
    }

    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      void runSearch(query, organism, 0);
    }, DEBOUNCE_MS);

    return cancelPendingSearch;
  }, [query, organism, runSearch, cancelPendingSearch]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    cancelPendingSearch();
    void runSearch(query, organism, 0);
  };

  const retrySearch = () => {
    cancelPendingSearch();
    if (activeQuery) {
      void runSearch(activeQuery, activeOrganism, offset);
    } else {
      void runSearch(query, organism, 0);
    }
  };

  const goToOffset = (nextOffset: number) => {
    cancelPendingSearch();
    void runSearch(activeQuery, activeOrganism, nextOffset);
  };

  const handleIngest = useCallback(
    async (accessionOverride?: string) => {
      if (ingestingRef.current) return;

      const accession = (accessionOverride ?? ingestAccession).trim();
      setIngestResult(null);
      setIngestError(null);
      setIngestValidation(null);

      if (!accession) {
        setIngestValidation("Enter a UniProt accession before ingesting.");
        return;
      }

      ingestingRef.current = true;
      setIngesting(true);
      try {
        const result = await apiClient.ingestProtein(accession);
        setIngestResult(result);
        setIngestAccession(result.accession);
        // Refresh the current search so the newly persisted protein appears.
        if (activeQuery) {
          void runSearch(activeQuery, activeOrganism, offset);
        }
      } catch (err) {
        setIngestError(
          err instanceof ApiClientError
            ? err.message
            : "Ingestion failed. Check the accession and that the ProtSynth API is running."
        );
      } finally {
        ingestingRef.current = false;
        setIngesting(false);
      }
    },
    [ingestAccession, activeQuery, activeOrganism, offset, runSearch]
  );

  const handleIngestSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleIngest();
  };

  const hasPrevious = offset > 0;
  const hasNext = offset + items.length < total;
  const rangeStart = items.length === 0 ? 0 : offset + 1;
  const rangeEnd = offset + items.length;

  return (
    <div className="space-y-6 pb-16">
      <header className="flex flex-col justify-between gap-4 border-b border-[#1E2127] pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
            Target Registry • Live API
          </span>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Explore Proteins
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Search persisted proteins and discover external UniProt candidates. External results are
            not persisted until you explicitly ingest them.
          </p>
        </div>
        <Link
          href="/proteins"
          className="rounded border border-[#2A2D35] bg-[#14161A] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
        >
          Open Protein Registry
        </Link>
      </header>

      {/* Search */}
      <Card title="Search proteins" subtitle="Accession, gene symbol, or protein name">
        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row" role="search">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. P69905, TP53, hemoglobin"
              aria-label="Search query"
              className="h-10 w-full rounded border border-[#282B31] bg-[#101010] pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none"
            />
          </div>
          <input
            type="text"
            value={organism}
            onChange={(event) => setOrganism(event.target.value)}
            placeholder="Organism (optional)"
            aria-label="Organism filter"
            className="h-10 rounded border border-[#282B31] bg-[#101010] px-3 text-sm text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none sm:w-56"
          />
          <button
            type="submit"
            className="inline-flex h-10 shrink-0 items-center justify-center rounded border border-[#DFFF00] bg-[#DFFF00] px-5 text-xs font-semibold tracking-wide text-[#050505] shadow-lime-glow-sm transition-all hover:bg-[#EAFF4D] focus:outline-none focus:ring-2 focus:ring-[#DFFF00]/40 sm:text-sm"
          >
            Search
          </button>
        </form>
      </Card>

      {/* Explicit ingestion */}
      <Card
        title="Ingest a protein"
        subtitle="Explicitly retrieve and persist one UniProt accession (never automatic)"
        badge="Explicit action"
      >
        <form onSubmit={handleIngestSubmit} className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <FlaskConical
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={ingestAccession}
              onChange={(event) => setIngestAccession(event.target.value)}
              placeholder="UniProt accession (e.g. P69905)"
              aria-label="UniProt accession to ingest"
              className="h-10 w-full rounded border border-[#282B31] bg-[#101010] pl-10 pr-4 font-mono text-sm text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={ingesting}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded border border-[#DFFF00] bg-[#DFFF00] px-5 text-xs font-semibold tracking-wide text-[#050505] transition-all hover:bg-[#EAFF4D] focus:outline-none focus:ring-2 focus:ring-[#DFFF00]/40 disabled:cursor-not-allowed disabled:border-[#2A2D34] disabled:bg-[#17191E] disabled:text-zinc-500 disabled:shadow-none"
          >
            {ingesting ? "Ingesting…" : "Ingest"}
          </button>
        </form>

        {ingestValidation && (
          <p role="alert" className="mt-2 text-xs text-rose-300">
            {ingestValidation}
          </p>
        )}

        {ingestError && (
          <div className="mt-3">
            <ErrorState title="Ingestion failed" message={ingestError} />
          </div>
        )}

        {ingestResult && (
          <div
            role="status"
            className="mt-3 flex flex-col gap-2 rounded border border-[#2B2F37] bg-[#0B0B0B] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#DFFF00]">
                {INGESTION_STATUS_LABEL[ingestResult.status]}
              </span>
              <span className="font-mono text-xs text-zinc-200">{ingestResult.accession}</span>
              <span className="font-mono text-[11px] text-zinc-500">
                {ingestResult.snapshot_created
                  ? "New source snapshot recorded"
                  : "Reused latest source snapshot"}
              </span>
            </div>
            <Link
              href={`/protein/${encodeURIComponent(ingestResult.protein_id)}`}
              className="inline-flex items-center gap-1 self-start rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[#DFFF00] transition-colors hover:bg-[#DFFF00] hover:text-[#050505] sm:self-center"
            >
              <span>Open persisted protein</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        )}
      </Card>

      {/* Results */}
      {error && (
        <div className="space-y-3">
          <ErrorState title="Search failed" message={error} />
          <button
            type="button"
            onClick={retrySearch}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!error && loading && (
        <div className="space-y-3" aria-label="Searching proteins">
          <LoadingSkeleton rows={5} />
        </div>
      )}

      {!error && !loading && !hasSearched && (
        <EmptyState
          badge="Search to begin"
          title="Search persisted proteins and UniProt candidates"
          description="Enter an accession, gene symbol, or protein name above. Persisted matches appear first; when nothing is stored locally, matching UniProt candidates are surfaced for explicit ingestion."
        />
      )}

      {!error && !loading && hasSearched && items.length === 0 && externalCandidates.length === 0 && (
        <EmptyState
          badge="No matches"
          title="No proteins matched this search"
          description="Try a different accession, gene symbol, or protein name. You can also ingest a known UniProt accession directly using the form above."
        />
      )}

      {!error && !loading && hasSearched && items.length > 0 && (
        <section className="space-y-3" aria-label="Persisted protein matches">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              In ProtSynth
              <span className="ml-2 rounded border border-[#DFFF00]/30 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#DFFF00]">
                PERSISTED
              </span>
            </h2>
            <span className="font-mono text-[11px] text-zinc-500">{total} match(es)</span>
          </div>

          <ul className="overflow-hidden rounded border border-[#24262B]">
            {items.map((protein) => (
              <li key={protein.id}>
                <Link
                  href={`/protein/${encodeURIComponent(protein.id)}`}
                  className="flex flex-col gap-2 bg-[#101010] px-4 py-3.5 transition-colors hover:bg-[#16171A] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#DFFF00]">
                        {protein.accession}
                      </span>
                      <span className="truncate text-sm font-semibold text-zinc-100">
                        {protein.name}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500">
                      <span>{protein.organism ?? "Organism not provided"}</span>
                      <span>{formatCount(protein.sequence_length)}</span>
                      <span>Source: {protein.source}</span>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 self-end font-mono text-[11px] text-zinc-400 sm:self-center">
                    Open 3D Workstation
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {total > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-zinc-400">
              <span>
                Showing {rangeStart}–{rangeEnd} of {total}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => goToOffset(Math.max(0, offset - PAGE_SIZE))}
                  disabled={!hasPrevious}
                  aria-label="Previous page"
                  className="rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => goToOffset(offset + PAGE_SIZE)}
                  disabled={!hasNext}
                  aria-label="Next page"
                  className="rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {!error && !loading && externalCandidates.length > 0 && (
        <section className="space-y-3" aria-label="External UniProt candidates">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              External UniProt Candidates
              <span className="ml-2 rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#00E5FF]">
                NOT IN PROTSYNTH
              </span>
            </h2>
            <span className="font-mono text-[11px] text-zinc-500">
              Not persisted — ingest explicitly to store
            </span>
          </div>

          <ul className="overflow-hidden rounded border border-[#24262B]">
            {externalCandidates.map((candidate) => (
              <li
                key={`${candidate.source}-${candidate.accession}`}
                className="flex flex-col gap-3 border-b border-[#1A1C20] bg-[#101010] px-4 py-3.5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-[#00E5FF]/40 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#00E5FF]">
                      {candidate.accession}
                    </span>
                    <span className="truncate text-sm font-semibold text-zinc-100">
                      {candidate.name || "Unnamed UniProt entry"}
                    </span>
                    <span className="rounded border border-[#2A2D34] bg-[#15171B] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                      External
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500">
                    <span>{candidate.organism ?? "Organism not provided"}</span>
                    <span>{formatCount(candidate.sequence_length)}</span>
                    <span>Source: {candidate.source}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleIngest(candidate.accession)}
                  disabled={ingesting}
                  className="shrink-0 self-start rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-[11px] font-medium text-[#DFFF00] transition-colors hover:bg-[#DFFF00] hover:text-[#050505] disabled:cursor-not-allowed disabled:opacity-40 sm:self-center"
                >
                  {ingesting ? "Ingesting…" : `Ingest ${candidate.accession}`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}