"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Evidence } from "@/types/api";

function renderProvenanceValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value == null) return "—";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Evidence detail (`/evidence/[evidenceId]`).
 *
 * Displays one persisted, claim-level evidence record and its provenance. It
 * does not infer scientific support from the record's existence.
 */
export default function EvidenceDetailPage() {
  const params = useParams<{ evidenceId: string }>();
  const rawId = params?.evidenceId;
  const evidenceId = Array.isArray(rawId) ? rawId[0] : rawId ?? "";

  const [evidence, setEvidence] = useState<Evidence | null>(null);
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
    setEvidence(null);

    apiClient
      .getEvidence(evidenceId)
      .then((record) => {
        if (!cancelled) setEvidence(record);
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
  }, [evidenceId, reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);

  if (loading) {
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

  const provenanceEntries = Object.entries(evidence.provenance ?? {});
  const isProteinEntity = evidence.entity_type === "protein";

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

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-[#00E5FF]">
            {evidence.evidence_type}
          </span>
          <span className="rounded border border-[#2A2D34] bg-[#15171B] px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-zinc-300">
            {evidence.verification_status}
          </span>
          <span className="font-mono text-[11px] text-zinc-500">
            Confidence: {evidence.confidence != null ? evidence.confidence.toFixed(2) : "not provided"}
          </span>
        </div>

        <h1 className="text-lg font-semibold leading-relaxed text-white sm:text-xl">
          {evidence.extracted_claim}
        </h1>

        {evidence.source_excerpt && (
          <blockquote className="border-l-2 border-[#2A2D34] pl-3 text-sm italic leading-relaxed text-zinc-400">
            {evidence.source_excerpt}
          </blockquote>
        )}
      </header>

      <section className="ps-panel rounded p-4">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
          Record &amp; Entity
        </h2>
        <dl className="mt-3 divide-y divide-[#1B1E24] text-xs">
          <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
            <dt className="text-zinc-500">Evidence UUID</dt>
            <dd className="break-all font-mono text-zinc-200">{evidence.id}</dd>
          </div>
          <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
            <dt className="text-zinc-500">Entity Type</dt>
            <dd className="font-mono text-zinc-200">{evidence.entity_type}</dd>
          </div>
          <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
            <dt className="text-zinc-500">Entity UUID</dt>
            <dd className="break-all font-mono text-zinc-200">
              {isProteinEntity ? (
                <Link
                  href={`/protein/${encodeURIComponent(evidence.entity_id)}`}
                  className="text-[#00E5FF] hover:underline"
                >
                  {evidence.entity_id}
                </Link>
              ) : (
                evidence.entity_id
              )}
            </dd>
          </div>
          <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
            <dt className="text-zinc-500">Publication Reference</dt>
            <dd className="break-all font-mono text-zinc-200">
              {evidence.publication_id ?? "—"}
            </dd>
          </div>
        </dl>

        {isProteinEntity && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/protein/${encodeURIComponent(evidence.entity_id)}`}
              className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1 font-mono text-[11px] text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
            >
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              Open associated protein
            </Link>
            <Link
              href={`/evidence?entity_type=protein&entity_id=${encodeURIComponent(evidence.entity_id)}`}
              className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1 font-mono text-[11px] text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
            >
              All evidence for this protein
            </Link>
          </div>
        )}
      </section>

      <section className="ps-panel rounded p-4">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
          Provenance
        </h2>
        {provenanceEntries.length > 0 ? (
          <dl className="mt-3 divide-y divide-[#1B1E24] text-xs">
            {provenanceEntries.map(([key, value]) => (
              <div
                key={key}
                className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-start"
              >
                <dt className="font-mono text-zinc-500">{key}</dt>
                <dd className="max-w-full break-words font-mono text-zinc-200 sm:max-w-[60%] sm:text-right">
                  {key === "source_url" && typeof value === "string" ? (
                    <a
                      href={value}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#00E5FF] hover:underline"
                    >
                      {value}
                    </a>
                  ) : (
                    renderProvenanceValue(value)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-2 text-xs text-zinc-500">No provenance metadata recorded.</p>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
          The presence of an evidence record does not establish scientific support. Confidence and
          verification status are separate, explicit fields.
        </p>
      </section>
    </div>
  );
}