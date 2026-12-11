"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, FileSearch, Search } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useEvidence } from "@/features/evidence/hooks/useEvidence";

export default function EvidencePage() {
  const [evidenceIdInput, setEvidenceIdInput] = useState("");
  const { evidence, isLoading, error, fetchById } = useEvidence();

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!evidenceIdInput.trim()) return;
    void fetchById(evidenceIdInput.trim());
  };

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
    </div>
  );
}
