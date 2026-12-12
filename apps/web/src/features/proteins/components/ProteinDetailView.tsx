"use client";

import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";

import { ProteinDetailLayout } from "@/components/protein/ProteinDetailLayout";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useProtein } from "@/features/proteins/hooks/useProtein";

interface ProteinDetailViewProps {
  identifier: string;
}

/**
 * Live backend-connected Protein Detail Container.
 *
 * Resolves `identifier` against `GET /api/v1/proteins/{id}` (supporting canonical UUIDs
 * as well as accession/gene resolution via supported search/list lookups).
 * Never silently presents fabricated or mock protein records when an ID is missing or offline.
 */
export function ProteinDetailView({ identifier }: ProteinDetailViewProps) {
  const { protein, resolvedVia, isLoading, error, reload } = useProtein(identifier);

  if (isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center space-y-4 px-6 py-12">
        <p className="font-mono text-xs uppercase tracking-widest text-[#DFFF00]">
          Resolving Target Identifier: {identifier}
        </p>
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error || !protein) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center space-y-5 px-6 py-12">
        <ErrorState
          title={
            error?.isNotFound
              ? `Protein Record Not Found (HTTP 404)`
              : error?.isNetworkUnavailable
                ? "ProtSynth Backend Unavailable"
                : `Unable to Load Protein (${error?.code ?? "UNKNOWN"})`
          }
          message={
            error?.message ??
            `No persisted protein record was returned for '${identifier}'.`
          }
        />

        <p className="font-mono text-xs text-zinc-500">
          Requested identifier: <span className="text-zinc-300">{identifier}</span>
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry Lookup</span>
          </button>

          <Link
            href="/explore"
            className="inline-flex items-center gap-1.5 rounded border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-4 py-2 font-mono text-xs text-[#00E5FF] hover:bg-[#00E5FF] hover:text-[#050505]"
          >
            <span>Search or Ingest in Explore</span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded border border-[#282B33] bg-[#101010] px-4 py-2 font-mono text-xs text-zinc-300 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    );
  }

  return <ProteinDetailLayout protein={protein} resolvedVia={resolvedVia} />;
}
