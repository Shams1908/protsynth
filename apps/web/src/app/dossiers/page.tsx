"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FolderKanban, RefreshCw } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useDossiers } from "@/features/dossiers/hooks/useDossiers";
import { useClientQueryParam } from "@/lib/use-client-query-param";
import type { Dossier } from "@/types/api";

const PAGE_SIZE = 20;

const columns: Column<Dossier>[] = [
  {
    key: "research_question",
    header: "Research Question",
    render: (row) => (
      <Link
        href={`/dossiers/${encodeURIComponent(row.id)}`}
        className="font-medium text-white hover:text-[#DFFF00]"
      >
        {row.research_question}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <span
        className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
          row.status === "open"
            ? "border-[#DFFF00]/40 bg-[#DFFF00]/10 text-[#DFFF00]"
            : "border-zinc-600 bg-zinc-800/50 text-zinc-300"
        }`}
      >
        {row.status}
      </span>
    ),
  },
  {
    key: "protein_id",
    header: "Target Protein UUID",
    render: (row) => (
      <Link
        href={`/protein/${encodeURIComponent(row.protein_id)}`}
        className="font-mono text-xs text-[#00E5FF] hover:underline"
      >
        {row.protein_id}
      </Link>
    ),
  },
  {
    key: "updated_at",
    header: "Updated",
    render: (row) => (
      <span className="font-mono text-xs text-zinc-400">{row.updated_at}</span>
    ),
  },
  {
    key: "actions",
    header: "Dossier",
    render: (row) => (
      <Link
        href={`/dossiers/${encodeURIComponent(row.id)}`}
        className="inline-flex items-center gap-1 font-mono text-xs text-[#DFFF00] hover:underline"
      >
        <span>Open</span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    ),
  },
];

export default function DossiersPage() {
  const proteinIdParam = useClientQueryParam("protein_id");
  const [offset, setOffset] = useState(0);

  // Reset to the first page whenever the filter changes.
  useEffect(() => {
    setOffset(0);
  }, [proteinIdParam]);

  const proteinId = proteinIdParam ?? null;
  const { dossiers, total, isLoading, error, refresh } = useDossiers(
    PAGE_SIZE,
    offset,
    proteinId
  );

  const hasPrevious = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;
  const firstRow = dossiers.length === 0 ? 0 : offset + 1;
  const lastRow = offset + dossiers.length;

  return (
    <div className="space-y-6 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E2127] pb-5">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
            GET /api/v1/dossiers
          </span>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-white">
            <FolderKanban className="h-6 w-6 text-[#DFFF00]" aria-hidden="true" />
            <span>Research Dossiers ({total})</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Target-specific research questions, curated evidence sets, and synthesis findings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {proteinId && (
            <Link
              href="/dossiers"
              className="rounded border border-[#282B33] bg-[#101010] px-3 py-1.5 font-mono text-xs text-zinc-300 hover:border-[#DFFF00]/45 hover:text-[#DFFF00]"
            >
              Show all dossiers
            </Link>
          )}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded border border-[#282B33] bg-[#101010] px-3.5 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Refresh Dossiers</span>
          </button>
        </div>
      </header>

      {isLoading && <LoadingSkeleton rows={4} />}

      {!isLoading && error && (
        <div className="space-y-3">
          <ErrorState
            title={
              error.isNotImplemented
                ? "Dossier Endpoints Not Registered on Active Backend"
                : error.isNetworkUnavailable
                  ? "Backend Connection Unavailable"
                  : `Failed to Load Dossiers (${error.code})`
            }
            message={error.message}
          />
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3.5 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
          >
            Retry Request
          </button>
        </div>
      )}

      {!isLoading && !error && dossiers.length === 0 && (
        <EmptyState
          badge="0 Dossiers"
          title="No research dossiers returned by backend"
          description="When dossiers are created for ingested protein targets, they appear here with status and direct detail links."
        />
      )}

      {!isLoading && !error && dossiers.length > 0 && (
        <Card
          title="Persisted Research Dossiers"
          subtitle={`Showing ${dossiers.length} of ${total} dossiers`}
          badge="LIVE API"
        >
          <DataTable columns={columns} rows={dossiers} rowKey={(row) => row.id} />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2127] pt-3">
            <span className="font-mono text-[11px] text-zinc-500">
              Showing {firstRow}–{lastRow} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
                disabled={!hasPrevious || isLoading}
                className="rounded border border-[#282B33] bg-[#101010] px-3 py-1 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-40"
              >
                Previous page
              </button>
              <button
                type="button"
                onClick={() => setOffset((value) => value + PAGE_SIZE)}
                disabled={!hasNext || isLoading}
                className="rounded border border-[#282B33] bg-[#101010] px-3 py-1 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-40"
              >
                Next page
              </button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
