"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { ClaimPayloadView } from "@/features/evidence/components/ClaimPayloadView";
import { EvidenceReviewHistory } from "@/features/evidence/components/EvidenceReviewHistory";
import { EvidenceReviewPanel } from "@/features/evidence/components/EvidenceReviewPanel";
import { EvidenceSourcesPanel } from "@/features/evidence/components/EvidenceSourcesPanel";
import {
  AssertionModeBadge,
  ClaimCategoryBadge,
  CorrectedByResearcherBadge,
  ExtractionRunStatusBadge,
  VerificationStatusBadge,
} from "@/features/evidence/components/EvidenceStatusBadge";
import type { EvidenceDetail } from "@/types/api";

interface EvidenceDetailWorkspaceProps {
  evidence: EvidenceDetail;
  onUpdated: (updated: EvidenceDetail) => void;
  onReloadEvidence: () => Promise<void>;
  showFullPageLink?: boolean;
  headingLevel?: "h1" | "h2";
}

function renderProvenanceValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value == null) return "—";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function EvidenceDetailWorkspace({
  evidence,
  onUpdated,
  onReloadEvidence,
  showFullPageLink = false,
  headingLevel = "h1",
}: EvidenceDetailWorkspaceProps) {
  const HeadingTag = headingLevel;
  const isProteinEntity = evidence.entity_type.toLowerCase() === "protein";
  const hasCorrection =
    evidence.corrected_payload !== null &&
    evidence.corrected_payload !== undefined &&
    Object.keys(evidence.corrected_payload).length > 0;
  const provenanceEntries = Object.entries(evidence.provenance ?? {});
  const sources = evidence.sources ?? [];
  const reviewHistory = evidence.review_history ?? [];

  return (
    <div className="space-y-5">
      {/* Header & Badges */}
      <header className="space-y-3 rounded border border-[#1E2127] bg-[#101216] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ClaimCategoryBadge
              category={evidence.claim_category}
              fallbackType={evidence.evidence_type}
            />
            <VerificationStatusBadge status={evidence.verification_status} />
            <AssertionModeBadge mode={evidence.assertion_mode} />
            {hasCorrection && <CorrectedByResearcherBadge />}
          </div>

          {showFullPageLink && (
            <Link
              href={`/evidence/${encodeURIComponent(evidence.id)}`}
              className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1 font-mono text-[11px] text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
            >
              <span>Open full page</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          )}
        </div>

        <HeadingTag className="text-base font-semibold leading-relaxed text-white sm:text-lg">
          {evidence.extracted_claim}
        </HeadingTag>

        {evidence.source_excerpt && (
          <blockquote className="border-l-2 border-[#2A2D34] pl-3 text-xs italic leading-relaxed text-zinc-400 sm:text-sm">
            {evidence.source_excerpt}
          </blockquote>
        )}

        <dl className="grid gap-2.5 border-t border-[#1D2026] pt-3 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-2.5">
            <dt className="text-[10px] uppercase text-zinc-500">
              Extraction Confidence (Automated)
            </dt>
            <dd className="mt-1 text-zinc-100">
              {evidence.confidence != null
                ? `${(evidence.confidence * 100).toFixed(1)}% (${evidence.confidence.toFixed(2)})`
                : "not provided"}
            </dd>
          </div>

          <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-2.5">
            <dt className="text-[10px] uppercase text-zinc-500">
              Verification Status (Human)
            </dt>
            <dd className="mt-1 uppercase text-[#DFFF00]">{evidence.verification_status}</dd>
          </div>

          <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-2.5">
            <dt className="text-[10px] uppercase text-zinc-500">Claim Category / Type</dt>
            <dd className="mt-1 text-zinc-200">
              {evidence.claim_category ?? evidence.evidence_type}
            </dd>
          </div>

          <div className="rounded border border-[#1E2128] bg-[#0B0B0B] p-2.5">
            <dt className="text-[10px] uppercase text-zinc-500">Record Version</dt>
            <dd className="mt-1 text-zinc-200">v{evidence.version ?? 0}</dd>
          </div>
        </dl>
      </header>

      {/* Original vs. Corrected Structured Payloads */}
      <ClaimPayloadView
        structuredPayload={evidence.structured_payload}
        correctedPayload={evidence.corrected_payload}
      />

      {/* Exact Supporting Sources with verified quote-offset highlighting */}
      <EvidenceSourcesPanel sources={sources} />

      {/* Researcher Review & Typed Correction Workflow */}
      <EvidenceReviewPanel
        evidence={evidence}
        onUpdated={onUpdated}
        onReloadEvidence={onReloadEvidence}
      />

      {/* Append-only Review History */}
      <EvidenceReviewHistory history={reviewHistory} />

      {/* Extraction Run Provenance (if extracted via LIT-3B) */}
      {evidence.extraction_run && (
        <section className="ps-panel space-y-2.5 rounded p-4" aria-label="Extraction run provenance">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              Extraction Run Provenance
            </h2>
            <ExtractionRunStatusBadge status={evidence.extraction_run.status} />
          </div>
          <dl className="grid gap-2 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-[10px] uppercase text-zinc-500">Run ID</dt>
              <dd className="break-all text-zinc-200">{evidence.extraction_run.id}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-zinc-500">Extractor</dt>
              <dd className="text-zinc-200">
                {evidence.extraction_run.extractor_type} · {evidence.extraction_run.extractor_version}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-zinc-500">Sections Scanned</dt>
              <dd className="text-zinc-200">
                {evidence.extraction_run.selected_section_types.join(", ") || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-zinc-500">Claims Created / Reused</dt>
              <dd className="text-zinc-200">
                {evidence.extraction_run.claims_created} / {evidence.extraction_run.claims_reused}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Record, Entity & Provenance Metadata */}
      <section className="ps-panel rounded p-4">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
          Record, Entity &amp; Provenance Metadata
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

        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
          The presence of an evidence record does not establish scientific support. Extraction
          confidence and human verification status are separate, explicit fields.
        </p>
      </section>
    </div>
  );
}
