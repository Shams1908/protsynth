"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useClientQueryParam } from "@/lib/use-client-query-param";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Dossier } from "@/types/api";

const PAGE_SIZE = 20;

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

/**
 * Dossier listing (`/dossiers`).
 *
 * Read-only view over persisted research dossiers. An optional `?protein_id=`
 * query parameter scopes the listing to one persisted protein. No dossier is
 * created or synthesised here.
 */
export default function DossiersPage() {
  const proteinFilter = useClientQueryParam("protein_id");

  const [items, setItems] = useState<Dossier[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (proteinFilter === undefined) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    apiClient
      .listDossiers(PAGE_SIZE, offset, proteinFilter)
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
  }, [offset, reloadToken, proteinFilter]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);
  const hasPrevious = offset > 0;
  const hasNext = offset + items.length < total;
  const rangeStart = items.length === 0 ? 0 : offset + 1;
  const rangeEnd = offset + items.length;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Research Dossiers</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Persisted research dossiers and their evidence references. Dossiers are read-only in this
            milestone; creation and synthesis are not enabled.
          </p>
        </div>
        {proteinFilter ? (
          <Link
            href="/dossiers"
            className="rounded border border-[#2A2D35] bg-[#14161A] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            Show all dossiers
          </Link>
        ) : (
          <Link
            href="/proteins"
            className="rounded border border-[#2A2D35] bg-[#14161A] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            Open Protein Registry
          </Link>
        )}
      </div>

      {proteinFilter && (
        <p className="font-mono text-[11px] text-zinc-500">
          Filtered to protein <span className="text-zinc-300">{proteinFilter}</span>
        </p>
      )}

      {error && (
        <div className="space-y-3">
          <ErrorState title="Unable to load dossiers" message={error} />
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

      {!error && loading && <LoadingSkeleton rows={5} />}

      {!error && !loading && total === 0 && (
        <EmptyState
          badge="No Dossiers"
          title="No research dossiers found"
          description={
            proteinFilter
              ? "No dossiers are recorded for this protein yet. Dossiers are created by the research pipeline, not by the frontend."
              : "No research dossiers have been persisted yet. Dossier creation and synthesis are not enabled in this milestone."
          }
        />
      )}

      {!error && !loading && total > 0 && (
        <div className="space-y-4">
          <ul className="overflow-hidden rounded border border-[#24262B]">
            {items.map((dossier) => (
              <li key={dossier.id}>
                <div className="flex flex-col gap-3 bg-[#101010] px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider ${
                          dossier.status === "open"
                            ? "border-[#DFFF00]/35 bg-[#DFFF00]/10 text-[#DFFF00]"
                            : "border-[#2A2D34] bg-[#15171B] text-zinc-400"
                        }`}
                      >
                        {dossier.status}
                      </span>
                      <Link
                        href={`/dossiers/${encodeURIComponent(dossier.id)}`}
                        className="truncate text-sm font-semibold text-zinc-100 transition-colors hover:text-[#DFFF00]"
                      >
                        {dossier.research_question}
                      </Link>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500">
                      <Link
                        href={`/protein/${encodeURIComponent(dossier.protein_id)}`}
                        className="text-[#00E5FF] hover:underline"
                      >
                        Protein {dossier.protein_id}
                      </Link>
                      <span>Created {formatDate(dossier.created_at)}</span>
                      <span>Updated {formatDate(dossier.updated_at)}</span>
                    </div>
                  </div>
                  <Link
                    href={`/dossiers/${encodeURIComponent(dossier.id)}`}
                    className="inline-flex shrink-0 items-center gap-1 self-end rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] sm:self-center"
                  >
                    <span>Open dossier</span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>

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