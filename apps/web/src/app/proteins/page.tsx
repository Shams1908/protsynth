"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { extractProteinChecksum } from "@/features/proteins/api/protein-api";
import { useProteins } from "@/features/proteins/hooks/useProteins";
import type { Protein } from "@/types/api";

const PAGE_SIZE = 20;

const columns: Column<Protein>[] = [
  {
    key: "accession",
    header: "Accession",
    render: (row) => (
      <span className="rounded border border-[#DFFF00]/40 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#DFFF00]">
        {row.accession}
      </span>
    ),
  },
  {
    key: "name",
    header: "Protein Name",
    render: (row) => (
      <Link
        href={`/protein/${encodeURIComponent(row.id)}`}
        className="font-medium text-white hover:text-[#DFFF00]"
      >
        {row.name}
      </Link>
    ),
  },
  {
    key: "organism",
    header: "Organism",
    render: (row) => <span className="text-zinc-300">{row.organism ?? "Unavailable"}</span>,
  },
  {
    key: "sequence_length",
    header: "Length",
    render: (row) => (
      <span className="font-mono text-xs text-zinc-300">
        {row.sequence_length !== null ? `${row.sequence_length} aa` : "Unavailable"}
      </span>
    ),
  },
  {
    key: "source",
    header: "Source",
    render: (row) => (
      <span className="font-mono text-xs uppercase text-[#00E5FF]">{row.source}</span>
    ),
  },
  {
    key: "checksum",
    header: "Checksum",
    render: (row) => {
      const checksum = extractProteinChecksum(row);
      return (
        <span className="font-mono text-xs text-zinc-400" title={checksum ?? undefined}>
          {checksum ? `${checksum.slice(0, 10)}…` : "—"}
        </span>
      );
    },
  },
  {
    key: "actions",
    header: "Detail",
    render: (row) => (
      <Link
        href={`/protein/${encodeURIComponent(row.id)}`}
        className="inline-flex items-center gap-1 font-mono text-xs text-[#DFFF00] hover:underline"
      >
        <span>Open</span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    ),
  },
];

export default function ProteinsPage() {
  const [offset, setOffset] = useState(0);
  const { proteins, total, isLoading, error, refresh } = useProteins({
    limit: PAGE_SIZE,
    offset,
  });

  const hasPrevious = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;
  const firstRow = proteins.length === 0 ? 0 : offset + 1;
  const lastRow = offset + proteins.length;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#DFFF00]">
            GET /api/v1/proteins
          </span>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-white">
            Protein Repository ({total})
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Canonical protein targets persisted in the ProtSynth PostgreSQL database.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded border border-[#282B33] bg-[#101010] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          <Link
            href="/explore"
            className="rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
          >
            Search & Ingest
          </Link>
        </div>
      </div>

      {isLoading && <LoadingSkeleton rows={4} />}

      {!isLoading && error && (
        <div className="space-y-3">
          <ErrorState
            title={
              error.isNetworkUnavailable
                ? "Backend Connection Unavailable"
                : `Failed to Fetch Proteins (${error.code})`
            }
            message={error.message}
          />
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3.5 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !error && proteins.length === 0 && (
        <EmptyState
          badge="0 Persisted Proteins"
          title="No proteins stored in repository"
          description="Use Explore & Ingest (/explore) to search or ingest canonical UniProt accessions."
        />
      )}

      {!isLoading && !error && proteins.length > 0 && (
        <Card
          title="Persisted Targets"
          subtitle={`Showing ${proteins.length} of ${total} database records`}
          badge="LIVE DB"
        >
          <DataTable columns={columns} rows={proteins} rowKey={(row) => row.id} />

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
