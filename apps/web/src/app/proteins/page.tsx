"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Protein } from "@/types/api";

const PAGE_SIZE = 20;

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

/**
 * Protein Registry (`/proteins`).
 *
 * Lists persisted proteins from `GET /api/v1/proteins`. Only real backend
 * records are shown; when the registry is empty we never substitute demo data.
 */
export default function ProteinRegistryPage() {
  const [items, setItems] = useState<Protein[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    apiClient
      .listProteins(PAGE_SIZE, offset)
      .then((response) => {
        if (cancelled) return;
        setItems(response.items);
        setTotal(response.total);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to reach the ProtSynth API. Check that the backend is running."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [offset, reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);
  const hasPrevious = offset > 0;
  const hasNext = offset + items.length < total;
  const rangeStart = items.length === 0 ? 0 : offset + 1;
  const rangeEnd = offset + items.length;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Protein Registry</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Persisted proteins stored in the ProtSynth database. Each record is identified by its
            internal ProtSynth UUID; the UniProt accession remains a separate scientific identifier.
          </p>
        </div>
        <Link
          href="/explore"
          className="rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
        >
          Search &amp; Ingest
        </Link>
      </div>

      {error && (
        <div className="space-y-3">
          <ErrorState title="Unable to load the protein registry" message={error} />
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!error && loading && (
        <div className="space-y-3" aria-label="Loading protein registry">
          <LoadingSkeleton rows={6} />
        </div>
      )}

      {!error && !loading && total === 0 && (
        <div className="space-y-4">
          <EmptyState
            badge="Registry Empty"
            title="No proteins have been ingested yet"
            description="Persisted proteins appear here after an explicit UniProt ingestion. Search for a target in Explore, then ingest it by accession to add it to the registry."
          />
          <div className="flex justify-center">
            <Link
              href="/explore"
              className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
            >
              Go to Explore
            </Link>
          </div>
        </div>
      )}

      {!error && !loading && total > 0 && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded border border-[#24262B]">
            <ul className="divide-y divide-[#1A1C20]">
              {items.map((protein) => (
                <li key={protein.id}>
                  <Link
                    href={`/protein/${encodeURIComponent(protein.id)}`}
                    className="flex flex-col gap-3 bg-[#101010] px-4 py-3.5 transition-colors hover:bg-[#16171A] sm:flex-row sm:items-center sm:justify-between"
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
                        <span>
                          {/* sequence_length may legitimately be null in the backend */}
                          {protein.sequence_length != null
                            ? `${protein.sequence_length} aa`
                            : "Length n/a"}
                        </span>
                        <span>Source: {protein.source}</span>
                        <span>Ingested {formatDate(protein.created_at)}</span>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 self-end font-mono text-[11px] text-zinc-400 sm:self-center">
                      <span className="hidden sm:inline">Open</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-zinc-400">
            <span>
              Showing {rangeStart}–{rangeEnd} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
                disabled={!hasPrevious}
                aria-label="Previous page"
                className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                onClick={() => setOffset((current) => current + PAGE_SIZE)}
                disabled={!hasNext}
                aria-label="Next page"
                className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}