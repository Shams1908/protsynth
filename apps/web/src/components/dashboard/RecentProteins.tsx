"use client";

import Link from "next/link";
import { ArrowUpRight, Database, Eye, RefreshCw } from "lucide-react";

import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { extractProteinChecksum } from "@/features/proteins/api/protein-api";
import type { ApiClientError } from "@/lib/api/errors";
import { DEFAULT_CHAIN_PALETTE } from "@/lib/chain-colors";
import type { Protein } from "@/types/api";

interface RecentProteinsProps {
  proteins: Protein[];
  total: number;
  isLoading: boolean;
  error: ApiClientError | null;
  activeViewerId: string;
  onRefresh: () => void;
  onSelectForViewer: (protein: Protein) => void;
}

/**
 * Displays live persisted Protein records retrieved from `GET /api/v1/proteins`.
 * Never falls back silently to fake protein records when the API is empty or unreachable.
 */
export function RecentProteins({
  proteins,
  total,
  isLoading,
  error,
  activeViewerId,
  onRefresh,
  onSelectForViewer,
}: RecentProteinsProps) {
  return (
    <section className="ps-panel rounded p-4 sm:p-5" aria-label="Persisted Proteins">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2025] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Repository Proteins
            </h2>
            <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#00E5FF]">
              LIVE API • {total}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Persisted targets from <code className="font-mono text-[11px]">GET /api/v1/proteins</code>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Refresh repository proteins"
            className="inline-flex items-center gap-1.5 rounded border border-[#282B32] bg-[#101010] px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>

          <Link
            href="/explore"
            className="font-mono text-xs text-[#DFFF00] hover:underline"
          >
            Explore & Ingest →
          </Link>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="mt-4">
          <LoadingSkeleton rows={3} />
        </div>
      )}

      {/* Error State (No silent mock fallback) */}
      {!isLoading && error && (
        <div className="mt-4 space-y-3">
          <ErrorState
            title={
              error.isNetworkUnavailable
                ? "Backend Connection Unavailable"
                : `API Error (${error.code})`
            }
            message={error.message}
          />
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry Connection</span>
          </button>
        </div>
      )}

      {/* Empty Database State */}
      {!isLoading && !error && proteins.length === 0 && (
        <div className="mt-4 rounded border border-dashed border-[#272A30] bg-[#0B0B0B] px-4 py-8 text-center">
          <Database className="mx-auto h-5 w-5 text-zinc-500" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-zinc-200">
            No persisted protein records in database
          </p>
          <p className="mx-auto mt-1 max-w-md text-[11px] text-zinc-400">
            The connected ProtSynth repository currently contains 0 ingested targets. Open Explore to search or ingest a UniProt accession.
          </p>
          <div className="mt-3">
            <Link
              href="/explore"
              className="inline-flex items-center gap-1 rounded border border-[#DFFF00]/55 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
            >
              <span>Go to Explore & Ingestion</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Live Protein List */}
      {!isLoading && !error && proteins.length > 0 && (
        <ul className="mt-3 divide-y divide-[#1A1C21]">
          {proteins.map((protein, idx) => {
            const isSelected = protein.id === activeViewerId;
            const checksum = extractProteinChecksum(protein);
            const swatchColor =
              DEFAULT_CHAIN_PALETTE[idx % DEFAULT_CHAIN_PALETTE.length] ?? "#DFFF00";

            return (
              <li
                key={protein.id}
                className={`flex flex-col gap-3 py-3.5 transition-colors first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between ${
                  isSelected ? "-mx-2 rounded bg-[#141612]/60 px-2" : ""
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {/* Small Structure / Accession Motif */}
                  <button
                    type="button"
                    onClick={() => onSelectForViewer(protein)}
                    title={`Preview ${protein.accession} in 3D viewer`}
                    aria-label={`Load ${protein.name} in 3D viewer`}
                    className={`relative flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded border bg-[#080808] transition-colors ${
                      isSelected
                        ? "border-[#DFFF00]/70 shadow-lime-glow-sm"
                        : "border-[#252830] hover:border-zinc-500"
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: swatchColor }}
                    />
                    <span className="mt-1 max-w-[42px] truncate font-mono text-[8px] font-bold text-zinc-300">
                      {protein.accession}
                    </span>
                  </button>

                  {/* Metadata */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/protein/${encodeURIComponent(protein.id)}`}
                        className="truncate text-sm font-semibold text-zinc-100 transition-colors hover:text-[#DFFF00]"
                      >
                        {protein.name}
                      </Link>
                      <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#DFFF00]">
                        {protein.accession}
                      </span>
                      <span className="rounded border border-[#282B33] bg-[#14161A] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#00E5FF]">
                        {protein.source}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-zinc-400">
                      <span>Organism: {protein.organism ?? "Unavailable"}</span>
                      <span>
                        Length:{" "}
                        {protein.sequence_length !== null
                          ? `${protein.sequence_length} aa`
                          : "Unavailable"}
                      </span>
                      {protein.gene_names.length > 0 && (
                        <span>Genes: {protein.gene_names.join(", ")}</span>
                      )}
                      {checksum && (
                        <span title={checksum}>
                          SHA-256: {checksum.slice(0, 10)}…
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions: Load in 3D + Canonical UUID Detail Link */}
                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => onSelectForViewer(protein)}
                    className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                      isSelected
                        ? "border-[#DFFF00]/50 bg-[#DFFF00]/15 text-[#DFFF00]"
                        : "border-[#272A30] bg-[#121316] text-zinc-300 hover:border-zinc-500 hover:text-white"
                    }`}
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>{isSelected ? "Active 3D" : "3D View"}</span>
                  </button>

                  <Link
                    href={`/protein/${encodeURIComponent(protein.id)}`}
                    className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1.5 font-mono text-[11px] font-medium text-zinc-100 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                  >
                    <span>Inspect</span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
