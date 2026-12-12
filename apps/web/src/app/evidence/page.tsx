"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, FileSearch, RefreshCw, Search } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useEvidence } from "@/features/evidence/hooks/useEvidence";
import { useEvidenceList } from "@/features/evidence/hooks/useEvidenceList";
import { useProteins } from "@/features/proteins/hooks/useProteins";

const EVIDENCE_PAGE_SIZE = 20;

export default function EvidencePage() {
  const [evidenceIdInput, setEvidenceIdInput] = useState("");
  const { evidence, isLoading, error, fetchById } = useEvidence();

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!evidenceIdInput.trim()) return;
    void fetchById(evidenceIdInput.trim());
  };

  // ---------------------------------------------------------------------------
  // Entity-based evidence registry (protein -> evidence claims)
  // ---------------------------------------------------------------------------
  const {
    proteins,
    isLoading: isProteinsLoading,
    error: proteinsError,
    refresh: refreshProteins,
  } = useProteins({ limit: 100, offset: 0 });

  const [selectedProteinId, setSelectedProteinId] = useState("");
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (!selectedProteinId && proteins.length > 0) {
      setSelectedProteinId(proteins[0]!.id);
    }
  }, [proteins, selectedProteinId]);

  useEffect(() => {
    setOffset(0);
  }, [selectedProteinId]);

  const selectedProtein =
    proteins.find((protein) => protein.id === selectedProteinId) ?? null;

  const {
    items: evidenceItems,
    total: evidenceTotal,
    isLoading: isEvidenceLoading,
    error: evidenceListError,
    reload: reloadEvidence,
  } = useEvidenceList(selectedProteinId || null, EVIDENCE_PAGE_SIZE, offset);

  const hasPrevious = offset > 0;
  const hasNext = offset + EVIDENCE_PAGE_SIZE < evidenceTotal;
  const firstRow = evidenceItems.length === 0 ? 0 : offset + 1;
  const lastRow = offset + evidenceItems.length;

  return (
    <div className="space-y-6 pb-16">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          GET /api/v1/evidence/&#123;evidence_id&#125;
        </span>
        <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-white">
          <FileSearch className="h-6 w-6 text-[#DFFF00]" aria-hidden="true" />
          <span>Experimental Evidence Explorer</span>
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Inspect claim-level scientific literature evidence, verbatim source excerpts, numeric confidence, and independent verification status.
        </p>
      </header>

      <Card
        title="Lookup Claim-Level Evidence by UUID"
        subtitle="Consumes GET /api/v1/evidence/{evidence_id}"
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={evidenceIdInput}
            onChange={(e) => setEvidenceIdInput(e.target.value)}
            placeholder="Enter Evidence UUID..."
            aria-label="Evidence UUID"
            className="h-10 flex-1 rounded border border-[#282B31] bg-[#0B0B0B] px-3.5 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none sm:text-sm"
          />
          <button
            type="submit"
            disabled={isLoading || !evidenceIdInput.trim()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded border border-[#DFFF00] bg-[#DFFF00] px-5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
            <span>{isLoading ? "Loading..." : "Fetch Evidence"}</span>
          </button>
        </form>
      </Card>

      {isLoading && <LoadingSkeleton rows={4} />}

      {!isLoading && error && (
        <ErrorState
          title={
            error.isNotFound
              ? "Evidence Record Not Found (HTTP 404)"
              : error.isNetworkUnavailable
                ? "Backend Connection Unavailable"
                : `Evidence Lookup Error (${error.code})`
          }
          message={error.message}
        />
      )}

      {!isLoading && !error && !evidence && (
        <EmptyState
          badge="Provenance Enforced"
          title="Enter an Evidence UUID above to inspect claim metadata"
          description="Confidence (0.0–1.0) and verification_status (unverified, verified, rejected, disputed) are displayed strictly as distinct backend fields."
        />
      )}

      {!isLoading && !error && evidence && (
        <Card
          title="Claim-Level Evidence Record"
          subtitle={`Evidence ID: ${evidence.id}`}
          badge={evidence.verification_status.toUpperCase()}
        >
          <div className="space-y-4 text-xs sm:text-sm">
            <div>
              <span className="font-mono text-[10px] uppercase text-zinc-500">
                Extracted Claim
              </span>
              <p className="mt-1 text-base font-medium text-white">
                {evidence.extracted_claim}
              </p>
            </div>

            <div>
              <span className="font-mono text-[10px] uppercase text-zinc-500">
                Source Excerpt
              </span>
              {evidence.source_excerpt ? (
                <blockquote className="mt-1.5 rounded border-l-2 border-[#DFFF00] bg-[#0B0B0B] p-3 italic text-zinc-300">
                  &ldquo;{evidence.source_excerpt}&rdquo;
                </blockquote>
              ) : (
                <p className="mt-1 text-xs text-zinc-500">
                  No verbatim source_excerpt recorded.
                </p>
              )}
            </div>

            <dl className="grid gap-3 border-t border-[#1D2026] pt-4 font-mono text-xs sm:grid-cols-3">
              <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
                <dt className="text-[10px] uppercase text-zinc-500">Evidence Type</dt>
                <dd className="mt-1 text-[#00E5FF]">{evidence.evidence_type}</dd>
              </div>

              <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
                <dt className="text-[10px] uppercase text-zinc-500">
                  Confidence (Automated)
                </dt>
                <dd className="mt-1 text-white">
                  {evidence.confidence !== null
                    ? `${(evidence.confidence * 100).toFixed(1)}% (${evidence.confidence})`
                    : "null (unscored)"}
                </dd>
              </div>

              <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
                <dt className="text-[10px] uppercase text-zinc-500">
                  Verification Status
                </dt>
                <dd className="mt-1 uppercase text-[#DFFF00]">
                  {evidence.verification_status}
                </dd>
              </div>

              <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
                <dt className="text-[10px] uppercase text-zinc-500">Associated Entity</dt>
                <dd className="mt-1 text-zinc-200">
                  {evidence.entity_type}: {evidence.entity_id}
                  {evidence.entity_type.toLowerCase() === "protein" && (
                    <Link
                      href={`/protein/${encodeURIComponent(evidence.entity_id)}`}
                      className="mt-1 flex items-center gap-1 text-[#DFFF00] hover:underline"
                    >
                      <span>Open Protein</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  )}
                </dd>
              </div>

              <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3">
                <dt className="text-[10px] uppercase text-zinc-500">Publication ID</dt>
                <dd className="mt-1 text-zinc-200">
                  {evidence.publication_id ?? "Unavailable"}
                </dd>
              </div>

              <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-3 sm:col-span-3">
                <dt className="text-[10px] uppercase text-zinc-500">Provenance Payload</dt>
                <dd className="mt-1 overflow-x-auto text-[11px] text-zinc-300">
                  {Object.keys(evidence.provenance ?? {}).length > 0
                    ? JSON.stringify(evidence.provenance, null, 2)
                    : "No additional provenance fields"}
                </dd>
              </div>
            </dl>
          </div>
        </Card>
      )}

      {/* Entity Evidence Registry (`GET /api/v1/evidence?entity_type=protein&entity_id=`) */}
      <Card
        title="Entity Evidence Registry"
        subtitle="GET /api/v1/proteins • GET /api/v1/evidence?entity_type=protein&entity_id="
        badge="LIVE API"
      >
        {isProteinsLoading && <LoadingSkeleton rows={3} />}

        {!isProteinsLoading && proteinsError && (
          <div className="space-y-3">
            <ErrorState
              title={`Unable to Load Proteins (${proteinsError.code})`}
              message={proteinsError.message}
            />
            <button
              type="button"
              onClick={() => void refreshProteins()}
              className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {!isProteinsLoading && !proteinsError && proteins.length === 0 && (
          <div className="space-y-4">
            <EmptyState
              badge="No Persisted Proteins"
              title="Ingest a protein before exploring evidence"
              description="Evidence claims are linked to persisted protein entities. Search for a UniProt accession in Explore and ingest it to begin."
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

        {!isProteinsLoading && !proteinsError && proteins.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <label className="flex flex-1 flex-col gap-1 text-xs text-zinc-400">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Entity (protein)
                </span>
                <select
                  aria-label="Select protein"
                  value={selectedProteinId}
                  onChange={(event) => setSelectedProteinId(event.target.value)}
                  className="h-10 w-full rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none"
                >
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

            {isEvidenceLoading && <LoadingSkeleton rows={3} />}

            {!isEvidenceLoading && evidenceListError && (
              <div className="space-y-3">
                <ErrorState
                  title={`Unable to Load Evidence (${evidenceListError.code})`}
                  message={evidenceListError.message}
                />
                <button
                  type="button"
                  onClick={() => void reloadEvidence()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              </div>
            )}

            {!isEvidenceLoading && !evidenceListError && evidenceItems.length === 0 && (
              <EmptyState
                badge="No Evidence"
                title="No evidence recorded for this protein"
                description="Claim-level evidence is extracted by the scientific pipeline. Nothing is fabricated when the repository has no records for this entity."
              />
            )}

            {!isEvidenceLoading && !evidenceListError && evidenceItems.length > 0 && (
              <div className="space-y-3">
                <ul className="space-y-2">
                  {evidenceItems.map((record) => (
                    <li
                      key={record.id}
                      className="flex flex-col justify-between gap-3 rounded border border-[#22252C] bg-[#0B0B0B] p-3.5 sm:flex-row sm:items-start"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
                            {record.evidence_type}
                          </span>
                          <span className="rounded border border-[#2A2D34] bg-[#15171B] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-300">
                            {record.verification_status}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500">
                            Confidence:{" "}
                            {record.confidence != null
                              ? record.confidence.toFixed(2)
                              : "not provided"}
                          </span>
                        </div>
                        <p className="text-sm font-medium leading-relaxed text-white">
                          {record.extracted_claim}
                        </p>
                        {record.source_excerpt && (
                          <p className="line-clamp-2 text-xs italic text-zinc-400">
                            &ldquo;{record.source_excerpt}&rdquo;
                          </p>
                        )}
                      </div>

                      <Link
                        href={`/evidence/${encodeURIComponent(record.id)}`}
                        className="inline-flex shrink-0 items-center gap-1 self-start rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#DFFF00] transition-colors hover:bg-[#DFFF00] hover:text-[#050505]"
                      >
                        <span>Open evidence</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2127] pt-3">
                  <span className="font-mono text-[11px] text-zinc-500">
                    Showing {firstRow}–{lastRow} of {evidenceTotal}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOffset((value) => Math.max(0, value - EVIDENCE_PAGE_SIZE))}
                      disabled={!hasPrevious || isEvidenceLoading}
                      className="rounded border border-[#282B33] bg-[#101010] px-3 py-1 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-40"
                    >
                      Previous page
                    </button>
                    <button
                      type="button"
                      onClick={() => setOffset((value) => value + EVIDENCE_PAGE_SIZE)}
                      disabled={!hasNext || isEvidenceLoading}
                      className="rounded border border-[#282B33] bg-[#101010] px-3 py-1 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-40"
                    >
                      Next page
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
