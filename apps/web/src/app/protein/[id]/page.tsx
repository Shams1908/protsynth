"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { RefreshCw } from "lucide-react";

import { ProteinRecordView } from "@/components/protein/ProteinRecordView";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Protein } from "@/types/api";

/**
 * Canonical protein detail route (`/protein/[id]`).
 *
 * Resolves the internal ProtSynth UUID against `GET /api/v1/proteins/{id}`.
 * There is no mock fallback: an unknown identifier renders an explicit
 * not-found state rather than a demo record.
 */
export default function ProteinDetailRoute() {
  const params = useParams<{ id: string }>();
  const rawId = params?.id;
  const proteinId = Array.isArray(rawId) ? rawId[0] : rawId ?? "";

  const [protein, setProtein] = useState<Protein | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!proteinId) {
      setProtein(null);
      setNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setError(null);
    setProtein(null);

    apiClient
      .getProtein(proteinId)
      .then((record) => {
        if (!cancelled) setProtein(record);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
          return;
        }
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
  }, [proteinId, reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);

  if (loading) {
    return (
      <div className="ps-scrollbar h-full overflow-y-auto px-4 py-10 sm:px-6">
        <div className="mx-auto w-full max-w-3xl" aria-label="Loading protein record">
          <LoadingSkeleton rows={7} />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="ps-scrollbar h-full overflow-y-auto px-4 py-10 sm:px-6">
        <div className="mx-auto w-full max-w-3xl space-y-4">
          <EmptyState
            badge="Not Found"
            title="Protein not found"
            description={`No persisted protein matches the internal identifier "${proteinId}". It may not have been ingested yet.`}
          />
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/proteins"
              className="rounded border border-[#2A2D35] bg-[#14161A] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
            >
              Back to Registry
            </Link>
            <Link
              href="/explore"
              className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
            >
              Search &amp; Ingest
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !protein) {
    return (
      <div className="ps-scrollbar h-full overflow-y-auto px-4 py-10 sm:px-6">
        <div className="mx-auto w-full max-w-3xl space-y-3">
          <ErrorState title="Unable to load protein" message={error ?? "Unknown error."} />
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return <ProteinRecordView protein={protein} />;
}