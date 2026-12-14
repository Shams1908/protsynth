"use client";

import { Cpu, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ExtractionRunStatusBadge } from "@/features/evidence/components/EvidenceStatusBadge";
import type { ApiClientError } from "@/lib/api/errors";
import type { ExtractionRun } from "@/types/api";

interface ExtractionRunsPanelProps {
  runs: ExtractionRun[];
  total: number;
  limit: number;
  offset: number;
  isLoading: boolean;
  error: ApiClientError | null;
  onRetry: () => void;
  onOffsetChange: (nextOffset: number) => void;
}

function formatTs(ts: string | null): string {
  if (!ts) return "—";
  try {
    const dt = new Date(ts);
    return Number.isNaN(dt.getTime()) ? ts : dt.toLocaleString();
  } catch {
    return ts;
  }
}

export function ExtractionRunsPanel({
  runs,
  total,
  limit,
  offset,
  isLoading,
  error,
  onRetry,
  onOffsetChange,
}: ExtractionRunsPanelProps) {
  if (isLoading) {
    return <LoadingSkeleton rows={4} />;
  }

  if (error) {
    return (
      <div className="space-y-3">
        <ErrorState
          title={`Unable to Load Extraction Runs (${error.code})`}
          message={error.message}
        />
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <EmptyState
        badge="No Extraction Runs"
        title="No extraction runs recorded for this protein"
        description="Deterministic evidence extraction runs appear here once executed against a publication's parsed full text."
      />
    );
  }

  return (
    <section className="space-y-3" aria-label="Extraction runs">
      <div className="flex items-center justify-between font-mono text-[11px] text-zinc-400">
        <span className="flex items-center gap-1.5">
          <Cpu className="h-3.5 w-3.5 text-[#00E5FF]" aria-hidden="true" />
          {total} extraction {total === 1 ? "run" : "runs"}
        </span>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <ul className="space-y-2.5">
        {runs.map((run) => (
          <li
            key={run.id}
            className="space-y-2.5 rounded border border-[#22252C] bg-[#0B0B0B] p-3.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <ExtractionRunStatusBadge status={run.status} />
                <span className="font-mono text-[11px] text-zinc-200">
                  {run.extractor_type} · {run.extractor_version}
                </span>
              </div>
              <span className="font-mono text-[10px] text-zinc-500">Run ID: {run.id}</span>
            </div>

            <dl className="grid gap-2 border-t border-[#1A1D24] pt-2.5 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[10px] uppercase text-zinc-500">Selected Sections</dt>
                <dd className="mt-0.5 text-zinc-200">
                  {run.selected_section_types.length > 0
                    ? run.selected_section_types.join(", ")
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-zinc-500">Input Paragraphs</dt>
                <dd className="mt-0.5 text-zinc-200">{run.input_paragraph_count}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-zinc-500">Claims Created / Reused</dt>
                <dd className="mt-0.5 text-zinc-200">
                  <span className="text-emerald-300">{run.claims_created} created</span> ·{" "}
                  <span className="text-zinc-400">{run.claims_reused} reused</span>
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-zinc-500">Started / Finished</dt>
                <dd className="mt-0.5 text-[10px] text-zinc-300">
                  {formatTs(run.started_at)} → {formatTs(run.finished_at)}
                </dd>
              </div>
            </dl>

            {(run.error_code || run.error_message) && (
              <div
                role="alert"
                className="rounded border border-rose-500/35 bg-rose-500/10 px-3 py-2 font-mono text-[11px] text-rose-200"
              >
                <strong>{run.error_code ?? "EXTRACTION_ERROR"}:</strong>{" "}
                {run.error_message ?? "Extraction run failed."}
              </div>
            )}
          </li>
        ))}
      </ul>

      {(() => {
        const hasPrevious = offset > 0;
        const hasNext = offset + limit < total;
        const firstRow = runs.length === 0 ? 0 : offset + 1;
        const lastRow = offset + runs.length;
        return (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2127] pt-3">
            <span className="font-mono text-[11px] text-zinc-500">
              Showing {firstRow}–{lastRow} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOffsetChange(Math.max(0, offset - limit))}
                disabled={!hasPrevious || isLoading}
                className="rounded border border-[#282B33] bg-[#101010] px-3 py-1 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-40"
              >
                Previous runs
              </button>
              <button
                type="button"
                onClick={() => onOffsetChange(offset + limit)}
                disabled={!hasNext || isLoading}
                className="rounded border border-[#282B33] bg-[#101010] px-3 py-1 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-40"
              >
                Next runs
              </button>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
