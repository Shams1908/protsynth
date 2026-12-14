"use client";

import Link from "next/link";
import { ArrowUpRight, BarChart3, RefreshCw } from "lucide-react";

import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import type { ApiClientError } from "@/lib/api/errors";
import type { AnalyticsOverview } from "@/types/api";

interface RepositoryDistributionsProps {
  overview: AnalyticsOverview | null;
  isLoading: boolean;
  error: ApiClientError | null;
  onRefresh: () => void;
}

// Confirmed backend enum definitions from `services/api/app/schemas/common.py`
const VERIFICATION_STATUSES = [
  { key: "unverified", label: "Unverified", barClass: "bg-amber-400" },
  { key: "verified", label: "Verified", barClass: "bg-emerald-400" },
  { key: "rejected", label: "Rejected", barClass: "bg-rose-400" },
  { key: "disputed", label: "Disputed", barClass: "bg-[#00E5FF]" },
] as const;

const STRUCTURE_TYPES = [
  { key: "experimental", label: "Experimental", barClass: "bg-[#DFFF00]" },
  { key: "predicted", label: "Predicted", barClass: "bg-[#00E5FF]" },
  { key: "unknown", label: "Unknown", barClass: "bg-zinc-500" },
] as const;

interface DistributionRow {
  key: string;
  label: string;
  count: number;
  barClass: string;
}

function buildCategoryRows(
  canonical: ReadonlyArray<{ key: string; label: string; barClass: string }>,
  incoming: Array<{ key: string; count: number }>
): DistributionRow[] {
  const counts = new Map<string, number>();
  for (const entry of incoming) {
    counts.set(entry.key, (counts.get(entry.key) ?? 0) + entry.count);
  }
  const seen = new Set<string>();
  const rows: DistributionRow[] = canonical.map((item) => {
    seen.add(item.key);
    return {
      key: item.key,
      label: item.label,
      count: counts.get(item.key) ?? 0,
      barClass: item.barClass,
    };
  });
  // Preserve any additional / unknown category returned by the API rather than discarding it
  for (const [key, count] of counts.entries()) {
    if (!seen.has(key)) {
      rows.push({
        key,
        label: key,
        count,
        barClass: "bg-violet-400",
      });
    }
  }
  return rows;
}

function barWidthPercent(count: number, total: number): number {
  if (total <= 0 || count <= 0) return 0;
  return Math.max(4, Math.min(100, Math.round((count / total) * 100)));
}

/**
 * Database-derived repository distributions (`GET /api/v1/analytics/overview`).
 * Renders grouped counts only — no fabricated time-series or historical trends.
 */
export function RepositoryDistributions({
  overview,
  isLoading,
  error,
  onRefresh,
}: RepositoryDistributionsProps) {
  const evidenceStatusRows = buildCategoryRows(
    VERIFICATION_STATUSES,
    (overview?.evidence.by_verification_status ?? []).map((entry) => ({
      key: entry.verification_status,
      count: entry.count,
    }))
  );
  const structureTypeRows = buildCategoryRows(
    STRUCTURE_TYPES,
    (overview?.structures.by_type ?? []).map((entry) => ({
      key: entry.structure_type,
      count: entry.count,
    }))
  );
  const topOrganisms = (overview?.proteins.by_organism ?? []).slice(0, 5);

  const isEmptyRepository =
    overview !== null &&
    overview.proteins.total === 0 &&
    overview.evidence.total === 0 &&
    overview.structures.total === 0 &&
    overview.dossiers.total === 0;

  return (
    <section
      className="ps-panel rounded p-4 sm:p-5"
      aria-label="Repository Distributions"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2025] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#00E5FF]" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Repository Distributions
            </h2>
            <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#00E5FF]">
              LIVE DB
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Grouped counts from{" "}
            <code className="font-mono text-[11px]">GET /api/v1/analytics/overview</code> (no
            synthetic time-series)
          </p>
        </div>

        <Link
          href="/analytics"
          className="inline-flex items-center gap-1 font-mono text-xs text-[#DFFF00] hover:underline"
        >
          <span>Full Analytics</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {isLoading && !overview && (
        <div className="mt-4">
          <LoadingSkeleton rows={3} />
        </div>
      )}

      {!isLoading && error && (
        <div className="mt-4 space-y-3">
          <ErrorState
            title={`Analytics Unavailable (${error.code})`}
            message={error.message}
          />
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Retry Analytics</span>
          </button>
        </div>
      )}

      {!isLoading && !error && overview && isEmptyRepository && (
        <div className="mt-4 rounded border border-dashed border-[#272A30] bg-[#0B0B0B] px-4 py-6 text-center">
          <p className="text-xs font-semibold text-zinc-200">
            No repository distributions recorded yet
          </p>
          <p className="mt-1 text-[11px] text-zinc-400">
            Ingest proteins, structures, or literature evidence to populate grouped database
            counts.
          </p>
        </div>
      )}

      {!isLoading && !error && overview && !isEmptyRepository && (
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {/* 1. Evidence Verification Status */}
          <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              <span>Evidence Status</span>
              <span className="text-zinc-500">{overview.evidence.total}</span>
            </div>
            <ul className="mt-2.5 space-y-2">
              {evidenceStatusRows.map((status) => {
                const width = barWidthPercent(status.count, overview.evidence.total);
                return (
                  <li key={status.key} className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-zinc-300">{status.label}</span>
                      <span className="text-white">{status.count}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded bg-[#181B22]">
                      <div
                        className={`h-full rounded ${status.barClass}`}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* 2. Top Protein Organisms */}
          <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              <span>Top Organisms</span>
              <span className="text-zinc-500">{overview.proteins.total}</span>
            </div>
            {topOrganisms.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">No persisted proteins yet.</p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {topOrganisms.map((entry, idx) => {
                  const label = entry.organism ?? "Unspecified";
                  const width = barWidthPercent(entry.count, overview.proteins.total);
                  return (
                    <li key={`${label}-${idx}`} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="truncate text-zinc-300" title={label}>
                          {label}
                        </span>
                        <span className="shrink-0 text-white">{entry.count}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded bg-[#181B22]">
                        <div
                          className="h-full rounded bg-[#DFFF00]"
                          style={{ width: `${width}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* 3. Structure Types */}
          <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              <span>Structure Types</span>
              <span className="text-zinc-500">{overview.structures.total}</span>
            </div>
            <ul className="mt-2.5 space-y-2">
              {structureTypeRows.map((st) => {
                const width = barWidthPercent(st.count, overview.structures.total);
                return (
                  <li key={st.key} className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-zinc-300">{st.label}</span>
                      <span className="text-white">{st.count}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded bg-[#181B22]">
                      <div
                        className={`h-full rounded ${st.barClass}`}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
