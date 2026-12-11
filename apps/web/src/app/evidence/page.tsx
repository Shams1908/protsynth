"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useClientQueryParam } from "@/lib/use-client-query-param";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Evidence, Protein } from "@/types/api";

const PAGE_SIZE = 20;

function readProvenanceString(
  provenance: Record<string, unknown> | null | undefined,
  key: string
): string | null {
  const value = provenance?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function VerificationBadge({ status }: { status: Evidence["verification_status"] }) {
  const tone =
    status === "verified"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : status === "rejected"
        ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
        : status === "disputed"
          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
          : "border-[#2A2D34] bg-[#15171B] text-zinc-400";
  return (
    <span className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${tone}`}>
      {status}
    </span>
  );
}

/**
 * Experimental Evidence Explorer (`/evidence`).
 *
 * Lists evidence genuinely associated with a persisted protein (the only
 * backend-supported entity relationship). An optional
 * `?entity_type=protein&entity_id={uuid}` query parameter preselects the protein.
 * It never displays mock publications or fabricated references.
 */
export default function EvidenceExplorerPage() {
  const initialEntityId = useClientQueryParam("entity_id");

  const [proteins, setProteins] = useState<Protein[]>([]);
  const [proteinsLoading, setProteinsLoading] = useState(true);
  const [proteinsError, setProteinsError] = useState<string | null>(null);
  const [proteinsReloadToken, setProteinsReloadToken] = useState(0);
  const [selectedProteinId, setSelectedProteinId] = useState<string>("");

  const [items, setItems] = useState<Evidence[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  // Load persisted proteins for the entity selector.
  useEffect(() => {
    let cancelled = false;
    setProteinsLoading(true);
    setProteinsError(null);
    apiClient
      .listProteins(100, 0)
      .then((response) => {
        if (!cancelled) setProteins(response.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setProteins([]);
          setProteinsError(
            err instanceof ApiClientError
              ? err.message
              : "Unable to load persisted proteins."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setProteinsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [proteinsReloadToken]);

  // Apply an entity id supplied via query string.
  useEffect(() => {
    if (initialEntityId) setSelectedProteinId(initialEntityId);
  }, [initialEntityId]);

  // Default to the first persisted protein when none is selected.
  useEffect(() => {
    if (selectedProteinId) return;
    if (proteins.length > 0) setSelectedProteinId(proteins[0]!.id);
  }, [proteins, selectedProteinId]);

  // Load evidence for the selected protein.
  useEffect(() => {
    if (!selectedProteinId) {
      setItems([]);
      setTotal(0);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    apiClient
      .listEvidence({
        entity_type: "protein",
        entity_id: selectedProteinId,
        limit: PAGE_SIZE,
        offset,
      })
      .then((response) => {
        if (cancelled) return;
        setItems(response.items);
        setTotal(response.total);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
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
  }, [selectedProteinId, offset, reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);
  const handleSelectProtein = (proteinId: string) => {
    setSelectedProteinId(proteinId);
    setOffset(0);
  };

  const hasPrevious = offset > 0;
  const hasNext = offset + items.length < total;
  const rangeStart = items.length === 0 ? 0 : offset + 1;
  const rangeEnd = offset + items.length;
  const selectedProtein = proteins.find((protein) => protein.id === selectedProteinId) ?? null;

  return (
    <div className="space-y-6 pb-12">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Evidence • Persisted Records
        </span>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">
          Experimental Evidence Explorer
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Claim-level evidence associated with a persisted protein. Evidence presence is not proof of a
          claim; confidence and human verification status are reported separately.
        </p>
      </header>

      {proteinsError && (
        <div className="space-y-3">
          <ErrorState title="Unable to load proteins" message={proteinsError} />
          <button
            type="button"
            onClick={() => setProteinsReloadToken((token) => token + 1)}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!proteinsError && proteinsLoading && <LoadingSkeleton rows={2} />}

      {!proteinsError && !proteinsLoading && proteins.length === 0 && (
        <div className="space-y-4">
          <EmptyState
            badge="No Persisted Proteins"
            title="Ingest a protein before exploring evidence"
            description="Evidence is associated with persisted proteins. Search for a UniProt accession in Explore and ingest it to begin."
          />
          <div className="flex justify-center">
            <Link
              href="/explore"
              className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
            >
              Go to Explore
            </Link>
          </div>
        </div>
      )}

      {!proteinsError && !proteinsLoading && proteins.length > 0 && (
        <div className="rounded border border-[#24262B] bg-[#101010]/90 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="flex flex-1 flex-col gap-1 text-xs text-zinc-400">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                Entity (protein)
              </span>
              <select
                aria-label="Select protein"
                value={selectedProteinId}
                onChange={(event) => handleSelectProtein(event.target.value)}
                className="h-10 w-full rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none"
              >
                {selectedProteinId && !selectedProtein && (
                  <option value={selectedProteinId}>Protein {selectedProteinId}</option>
                )}
                {proteins.map((protein) => (
                  <option key={protein.id} value={protein.id}>
                    {protein.accession} — {protein.name}
                  </option>
                ))}
              </select>
            </label>
            {selectedProtein && (
              <Link
                href={`/protein/${encodeURIComponent(selectedProtein.id)}`}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-[11px] text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
              >
                Open protein record
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="space-y-3">
          <ErrorState title="Unable to load evidence" message={error} />
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!error && loading && <LoadingSkeleton rows={4} />}

      {!error && !loading && selectedProteinId && total === 0 && (
        <EmptyState
          badge="No Evidence"
          title="No evidence recorded for this protein"
          description="No claim-level evidence is associated with this persisted protein yet. This is an honest empty result, not a loading or synthesis state."
        />
      )}

      {!error && !loading && total > 0 && (
        <section className="space-y-3" aria-label="Persisted evidence">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Evidence Records
              <span className="ml-2 rounded border border-[#DFFF00]/30 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#DFFF00]">
                PERSISTED
              </span>
            </h2>
            <span className="font-mono text-[11px] text-zinc-500">{total} record(s)</span>
          </div>

          <ul className="space-y-3">
            {items.map((evidence) => {
              const sourceName = readProvenanceString(evidence.provenance, "source_name");
              const sourceIdentifier = readProvenanceString(evidence.provenance, "source_identifier");
              const sourceUrl = readProvenanceString(evidence.provenance, "source_url");
              return (
                <li
                  key={evidence.id}
                  className="rounded border border-[#24262B] bg-[#101010] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
                        {evidence.evidence_type}
                      </span>
                      <VerificationBadge status={evidence.verification_status} />
                      <span className="font-mono text-[10px] text-zinc-500">
                        Confidence:{" "}
                        {evidence.confidence != null ? evidence.confidence.toFixed(2) : "not provided"}
                      </span>
                    </div>
                    <Link
                      href={`/evidence/${encodeURIComponent(evidence.id)}`}
                      className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1 font-mono text-[11px] text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                    >
                      Open evidence
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-zinc-100">
                    {evidence.extracted_claim}
                  </p>

                  {evidence.source_excerpt && (
                    <blockquote className="mt-2 border-l-2 border-[#2A2D34] pl-3 text-xs italic leading-relaxed text-zinc-400">
                      {evidence.source_excerpt}
                    </blockquote>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#1A1C20] pt-2 font-mono text-[10px] text-zinc-500">
                    <span>Entity: {evidence.entity_type} {evidence.entity_id}</span>
                    {sourceName && <span>Source: {sourceName}</span>}
                    {sourceIdentifier && <span>Identifier: {sourceIdentifier}</span>}
                    {evidence.publication_id && <span>Publication: {evidence.publication_id}</span>}
                    {sourceUrl && (
                      <a
                        href={sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#00E5FF] hover:underline"
                      >
                        Source URL
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-zinc-400">
            <span>
              Showing {rangeStart}–{rangeEnd} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
                disabled={!hasPrevious}
                aria-label="Previous page"
                className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                onClick={() => setOffset((current) => current + PAGE_SIZE)}
                disabled={!hasNext}
                aria-label="Next page"
                className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}