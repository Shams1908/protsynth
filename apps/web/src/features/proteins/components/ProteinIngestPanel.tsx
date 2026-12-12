"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, DownloadCloud } from "lucide-react";

import { ErrorState } from "@/components/ui/ErrorState";
import type { ApiClientError } from "@/lib/api/errors";
import type { ProteinIngestResponse } from "@/types/api";

interface ProteinIngestPanelProps {
  initialAccession?: string;
  isIngesting: boolean;
  validationError: string | null;
  ingestError: ApiClientError | null;
  lastResult: ProteinIngestResponse | null;
  onSubmitAccession: (accession: string) => Promise<void>;
}

/**
 * Accession-based protein ingestion workflow (`POST /api/v1/proteins/ingest`).
 * Validates input client-side, submits exact backend payload, displays verbatim
 * backend response metadata (`protein_id`, `created`, `updated`, `content_hash`,
 * `snapshot_id`), and handles duplicate/conflict/validation/unwired states cleanly.
 */
export function ProteinIngestPanel({
  initialAccession = "",
  isIngesting,
  validationError,
  ingestError,
  lastResult,
  onSubmitAccession,
}: ProteinIngestPanelProps) {
  const [accessionInput, setAccessionInput] = useState(initialAccession);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await onSubmitAccession(accessionInput);
  };

  const resolvedProteinId =
    lastResult?.protein_id ?? lastResult?.id ?? lastResult?.protein?.id ?? null;

  // Backend authority: `POST /proteins/ingest` returns an `IngestionStatus`
  // (`created` | `updated` | `unchanged`). Legacy boolean shapes are tolerated
  // for older deployments, but `status` always wins when present.
  const ingestionStatus: "created" | "updated" | "unchanged" | null = lastResult
    ? lastResult.status === "created" ||
      (lastResult.status === undefined && lastResult.created === true)
      ? "created"
      : lastResult.status === "updated" ||
          (lastResult.status === undefined && lastResult.created === false && lastResult.updated === true)
        ? "updated"
        : "unchanged"
    : null;

  return (
    <section
      aria-label="Protein Ingestion Workflow"
      className="ps-panel space-y-4 rounded p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2127] pb-3">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
            POST /api/v1/proteins/ingest
          </span>
          <h2 className="mt-0.5 text-sm font-semibold text-white">
            Ingest Protein by Canonical Accession
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Retrieve, normalize, checksum, and persist a target record (e.g., UniProt accession{" "}
            <code className="font-mono text-zinc-300">P69905</code> or{" "}
            <code className="font-mono text-zinc-300">P04637</code>).
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
        <input
          type="text"
          value={accessionInput}
          disabled={isIngesting}
          onChange={(e) => setAccessionInput(e.target.value)}
          placeholder="Enter UniProt accession (e.g. P69905, P04637)..."
          aria-label="Protein accession to ingest"
          className="h-10 flex-1 rounded border border-[#282B31] bg-[#0C0C0C] px-3.5 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#00E5FF]/70 focus:outline-none disabled:opacity-60 sm:text-sm"
        />

        <button
          type="submit"
          disabled={isIngesting}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded border border-[#00E5FF] bg-[#00E5FF] px-5 text-xs font-semibold text-[#050505] transition-colors hover:bg-[#4DF0FF] disabled:opacity-50 sm:text-sm"
        >
          <DownloadCloud className="h-4 w-4" aria-hidden="true" />
          <span>{isIngesting ? "Ingesting Target..." : "Ingest Accession"}</span>
        </button>
      </form>

      {/* Client-Side Input Validation Feedback */}
      {validationError && (
        <div
          role="alert"
          className="rounded border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200"
        >
          {validationError}
        </div>
      )}

      {/* Backend API Error Feedback */}
      {ingestError && (
        <ErrorState
          title={
            ingestError.isConflict
              ? "Duplicate Protein Record"
              : ingestError.isValidationError
                ? "Accession Validation / Normalization Failed"
                : ingestError.isNotImplemented
                  ? "Ingestion Endpoint Not Registered on Active Server"
                  : `Ingestion Error (${ingestError.code})`
          }
          message={ingestError.message}
        />
      )}

      {/* Verbatim Backend Ingestion Result */}
      {lastResult && (
        <div
          role="status"
          className="rounded border border-emerald-500/40 bg-emerald-950/20 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span className="font-semibold">
                Ingestion Completed for {lastResult.accession}
              </span>
              {ingestionStatus === "created" && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] uppercase">
                  Created
                </span>
              )}
              {ingestionStatus === "updated" && (
                <span className="rounded bg-[#00E5FF]/20 px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#00E5FF]">
                  Updated
                </span>
              )}
              {ingestionStatus === "unchanged" && (
                <span className="rounded bg-zinc-700/40 px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-300">
                  Unchanged
                </span>
              )}
            </div>

            {resolvedProteinId && (
              <Link
                href={`/protein/${encodeURIComponent(resolvedProteinId)}`}
                className="inline-flex items-center gap-1 rounded border border-[#DFFF00]/60 bg-[#DFFF00]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
              >
                <span>Open Persisted Protein</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          <dl className="mt-3 grid gap-2 border-t border-emerald-500/20 pt-2.5 font-mono text-[11px] text-zinc-300 sm:grid-cols-2">
            {resolvedProteinId && (
              <div>
                <dt className="text-[9px] uppercase text-zinc-500">Protein UUID</dt>
                <dd className="truncate">{resolvedProteinId}</dd>
              </div>
            )}
            {lastResult.snapshot_id && (
              <div>
                <dt className="text-[9px] uppercase text-zinc-500">Source Snapshot ID</dt>
                <dd className="truncate">
                  {lastResult.snapshot_id}{" "}
                  {typeof lastResult.snapshot_created === "boolean"
                    ? `(${lastResult.snapshot_created ? "new" : "reused"})`
                    : ""}
                </dd>
              </div>
            )}
            {(lastResult.content_hash || lastResult.sequence_checksum) && (
              <div className="sm:col-span-2">
                <dt className="text-[9px] uppercase text-zinc-500">Content / Sequence Hash</dt>
                <dd className="truncate">
                  {lastResult.content_hash ?? lastResult.sequence_checksum}
                </dd>
              </div>
            )}
            {lastResult.retrieved_at && (
              <div className="sm:col-span-2">
                <dt className="text-[9px] uppercase text-zinc-500">Retrieved Timestamp</dt>
                <dd>{lastResult.retrieved_at}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </section>
  );
}
