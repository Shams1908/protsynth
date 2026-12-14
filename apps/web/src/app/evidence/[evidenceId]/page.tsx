"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { EvidenceDetailWorkspace } from "@/features/evidence/components/EvidenceDetailWorkspace";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { EvidenceDetail } from "@/types/api";

/**
 * Evidence detail & review page (`/evidence/[evidenceId]`).
 *
 * Renders the full claim detail workspace: original vs. corrected payloads,
 * verified source paragraph provenance, typed correction & review workflow,
 * append-only review history, and extraction run provenance.
 */
export default function EvidenceDetailPage() {
  const params = useParams<{ evidenceId: string }>();
  const rawId = params?.evidenceId;
  const evidenceId = Array.isArray(rawId) ? rawId[0] : rawId ?? "";

  const [evidence, setEvidence] = useState<EvidenceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!evidenceId) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setError(null);

    apiClient
      .getEvidence(evidenceId)
      .then((record) => {
        if (!cancelled) setEvidence(record);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
          setEvidence(null);
          return;
        }
        setEvidence(null);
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
  }, [evidenceId, reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);

  const reloadInPlace = useCallback(async () => {
    if (!evidenceId) return;
    const latest = await apiClient.getEvidence(evidenceId);
    setEvidence(latest);
  }, [evidenceId]);

  if (loading && !evidence) {
    return (
      <div className="space-y-6 pb-12" aria-label="Loading evidence record">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="space-y-4 pb-12">
        <EmptyState
          badge="Not Found"
          title="Evidence record not found"
          description={`No persisted evidence matches the internal identifier "${evidenceId}".`}
        />
        <Link
          href="/evidence"
          className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#14161A] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Evidence Explorer
        </Link>
      </div>
    );
  }

  if (error || !evidence) {
    return (
      <div className="space-y-3 pb-12">
        <ErrorState title="Unable to load evidence record" message={error ?? "Unknown error."} />
        <button
          type="button"
          onClick={retry}
          className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2026] pb-4">
        <Link
          href="/evidence"
          className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 transition-colors hover:text-[#DFFF00]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Evidence Explorer
        </Link>
        <span className="rounded border border-[#2C3038] bg-[#14161A] px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
          Persisted Evidence
        </span>
      </div>

      <EvidenceDetailWorkspace
        evidence={evidence}
        onUpdated={(updated) => setEvidence(updated)}
        onReloadEvidence={reloadInPlace}
      />
    </div>
  );
}
