"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { DossierDetail } from "@/types/api";

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

/**
 * Dossier detail (`/dossiers/[dossierId]`).
 *
 * Shows dossier metadata and its evidence references (ids only) using the
 * internal dossier UUID. It does not fabricate findings, conclusions, or
 * publication metadata.
 */
export default function DossierDetailPage() {
  const params = useParams<{ dossierId: string }>();
  const rawId = params?.dossierId;
  const dossierId = Array.isArray(rawId) ? rawId[0] : rawId ?? "";

  const [dossier, setDossier] = useState<DossierDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!dossierId) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setError(null);
    setDossier(null);

    apiClient
      .getDossier(dossierId)
      .then((record) => {
        if (!cancelled) setDossier(record);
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
  }, [dossierId, reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);

  if (loading) {
    return (
      <div className="space-y-6 pb-12" aria-label="Loading dossier">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="space-y-4 pb-12">
        <EmptyState
          badge="Not Found"
          title="Dossier not found"
          description={`No persisted dossier matches the internal identifier "${dossierId}".`}
        />
        <Link
          href="/dossiers"
          className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#14161A] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Dossiers
        </Link>
      </div>
    );
  }

  if (error || !dossier) {
    return (
      <div className="space-y-3 pb-12">
        <ErrorState title="Unable to load dossier" message={error ?? "Unknown error."} />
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
          href="/dossiers"
          className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 transition-colors hover:text-[#DFFF00]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Dossiers
        </Link>
        <span className="rounded border border-[#2C3038] bg-[#14161A] px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
          Persisted Dossier
        </span>
      </div>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider ${
              dossier.status === "open"
                ? "border-[#DFFF00]/35 bg-[#DFFF00]/10 text-[#DFFF00]"
                : "border-[#2A2D34] bg-[#15171B] text-zinc-400"
            }`}
          >
            {dossier.status}
          </span>
          <Link
            href={`/protein/${encodeURIComponent(dossier.protein_id)}`}
            className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[11px] text-[#00E5FF] hover:underline"
          >
            Protein {dossier.protein_id}
          </Link>
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
          {dossier.research_question}
        </h1>

        <dl className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Dossier UUID
            </dt>
            <dd className="mt-1 break-all font-mono text-xs text-zinc-200">{dossier.id}</dd>
          </div>
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">Created</dt>
            <dd className="mt-1 font-mono text-xs text-zinc-200">{formatDateTime(dossier.created_at)}</dd>
          </div>
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">Updated</dt>
            <dd className="mt-1 font-mono text-xs text-zinc-200">{formatDateTime(dossier.updated_at)}</dd>
          </div>
        </dl>
      </header>

      <section className="ps-panel rounded p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Evidence References
          </h2>
          <span className="font-mono text-[11px] text-zinc-500">
            {dossier.evidence.length} reference{dossier.evidence.length === 1 ? "" : "s"}
          </span>
        </div>

        {dossier.evidence.length === 0 ? (
          <p className="mt-3 text-xs text-zinc-500">
            This dossier has no evidence references yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[#1A1C20] overflow-hidden rounded border border-[#24262B]">
            {dossier.evidence.map((reference) => (
              <li key={reference.id}>
                <Link
                  href={`/evidence/${encodeURIComponent(reference.evidence_id)}`}
                  className="flex flex-col gap-1.5 bg-[#101010] px-4 py-3 transition-colors hover:bg-[#16171A] sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-[#DFFF00]/40 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#DFFF00]">
                      Evidence {reference.evidence_id}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      Linked {formatDateTime(reference.created_at)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 self-start font-mono text-[11px] text-zinc-400 sm:self-center">
                    Open evidence
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
          Evidence references are identifiers only. This view does not include AI synthesis, findings,
          or scientific conclusions.
        </p>
      </section>
    </div>
  );
}