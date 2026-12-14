"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, FileSearch, RefreshCw, Search } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { EvidenceDetailWorkspace } from "@/features/evidence/components/EvidenceDetailWorkspace";
import {
  ClaimCategoryBadge,
  CorrectedByResearcherBadge,
  VerificationStatusBadge,
} from "@/features/evidence/components/EvidenceStatusBadge";
import { EvidenceSummaryBar } from "@/features/evidence/components/EvidenceSummaryBar";
import { ExtractionRunsPanel } from "@/features/evidence/components/ExtractionRunsPanel";
import { useEvidence } from "@/features/evidence/hooks/useEvidence";
import { useEvidenceList } from "@/features/evidence/hooks/useEvidenceList";
import { useEvidenceSummary } from "@/features/evidence/hooks/useEvidenceSummary";
import { useExtractionRuns } from "@/features/evidence/hooks/useExtractionRuns";
import { useProteins } from "@/features/proteins/hooks/useProteins";
import type { ClaimCategory, EvidenceDetail, VerificationStatus } from "@/types/api";

const EVIDENCE_PAGE_SIZE = 20;
const EXTRACTION_RUNS_PAGE_SIZE = 20;

type WorkspaceTab = "claims" | "runs";

function readRequestedProteinIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const entityType = (params.get("entity_type") ?? "protein").trim().toLowerCase();
  if (entityType !== "protein") return null;
  const entityId = params.get("entity_id")?.trim();
  return entityId ? entityId : null;
}

export default function EvidencePage() {
  // ---------------------------------------------------------------------------
  // Direct UUID lookup (`GET /api/v1/evidence/{evidence_id}`)
  // ---------------------------------------------------------------------------
  const [evidenceIdInput, setEvidenceIdInput] = useState("");
  const {
    evidence: lookupEvidence,
    isLoading: isLookupLoading,
    error: lookupError,
    fetchById: fetchLookupById,
    setEvidence: setLookupEvidence,
    clear: clearLookup,
  } = useEvidence();

  const handleLookupSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const targetId = evidenceIdInput.trim();
    if (!targetId) return;
    if (lookupEvidence && lookupEvidence.id !== targetId) {
      clearLookup();
    }
    void fetchLookupById(targetId);
  };

  // Selected claim inside the Entity Evidence Registry master-detail pane
  const {
    evidence: selectedEvidence,
    isLoading: isDetailLoading,
    error: detailError,
    fetchById: fetchDetailById,
    setEvidence: setSelectedEvidence,
    clear: clearDetail,
  } = useEvidence();

  // ---------------------------------------------------------------------------
  // Protein selection, filters, tabs, and pagination
  // ---------------------------------------------------------------------------
  const {
    proteins,
    isLoading: isProteinsLoading,
    error: proteinsError,
    refresh: refreshProteins,
  } = useProteins({ limit: 100, offset: 0 });

  const [selectedProteinId, setSelectedProteinId] = useState("");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("claims");
  const [claimCategory, setClaimCategory] = useState<ClaimCategory | null>(null);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus | null>(null);
  const [offset, setOffset] = useState(0);
  const [runsOffset, setRunsOffset] = useState(0);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedProteinId && proteins.length > 0) {
      const requestedId = readRequestedProteinIdFromUrl();
      const matched = requestedId
        ? proteins.find((protein) => protein.id === requestedId)
        : null;
      setSelectedProteinId(matched ? matched.id : proteins[0]!.id);
    }
  }, [proteins, selectedProteinId]);

  useEffect(() => {
    setOffset(0);
  }, [selectedProteinId, claimCategory, verificationStatus]);

  useEffect(() => {
    setRunsOffset(0);
    setSelectedClaimId(null);
    clearDetail();
  }, [selectedProteinId, clearDetail]);

  const selectedProtein =
    proteins.find((protein) => protein.id === selectedProteinId) ?? null;

  const {
    summary,
    isLoading: isSummaryLoading,
    error: summaryError,
    reload: reloadSummary,
  } = useEvidenceSummary(selectedProteinId || null);

  const {
    items: evidenceItems,
    total: evidenceTotal,
    isLoading: isEvidenceLoading,
    error: evidenceListError,
    reload: reloadEvidence,
  } = useEvidenceList(selectedProteinId || null, EVIDENCE_PAGE_SIZE, offset, "protein", {
    claimCategory,
    verificationStatus,
  });

  const {
    runs: extractionRuns,
    total: extractionRunsTotal,
    isLoading: isRunsLoading,
    error: runsError,
    reload: reloadRuns,
  } = useExtractionRuns(
    activeTab === "runs" ? selectedProteinId || null : null,
    EXTRACTION_RUNS_PAGE_SIZE,
    runsOffset
  );

  const handleSelectClaim = useCallback(
    (claimId: string) => {
      if (claimId !== selectedClaimId) {
        clearDetail();
      }
      setSelectedClaimId(claimId);
      void fetchDetailById(claimId);
    },
    [selectedClaimId, clearDetail, fetchDetailById]
  );

  const handleEvidenceUpdated = useCallback(
    (updated: EvidenceDetail) => {
      setSelectedEvidence(updated);
      void reloadEvidence();
      void reloadSummary();
    },
    [setSelectedEvidence, reloadEvidence, reloadSummary]
  );

  const handleReloadSelectedDetail = useCallback(async () => {
    if (!selectedClaimId) return;
    await fetchDetailById(selectedClaimId, { preserveExisting: true });
  }, [selectedClaimId, fetchDetailById]);

  const hasPrevious = offset > 0;
  const hasNext = offset + EVIDENCE_PAGE_SIZE < evidenceTotal;
  const firstRow = evidenceItems.length === 0 ? 0 : offset + 1;
  const lastRow = offset + evidenceItems.length;
  const hasActiveFilters = claimCategory !== null || verificationStatus !== null;

  return (
    <div className="space-y-6 pb-16">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Evidence Review &amp; Verification Workspace
        </span>
        <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-white">
          <FileSearch className="h-6 w-6 text-[#DFFF00]" aria-hidden="true" />
          <span>Experimental Evidence Explorer</span>
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Audit extracted protein claims against verbatim full-text sources, submit typed
          researcher corrections, and record append-only verification decisions.
        </p>
      </header>

      {/* Direct UUID lookup */}
      <Card
        title="Lookup Claim-Level Evidence by UUID"
        subtitle="GET /api/v1/evidence/{evidence_id}"
      >
        <div className="space-y-4">
          <form onSubmit={handleLookupSubmit} className="flex flex-col gap-2.5 sm:flex-row">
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
              disabled={isLookupLoading || !evidenceIdInput.trim()}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded border border-[#DFFF00] bg-[#DFFF00] px-5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{isLookupLoading ? "Loading..." : "Fetch Evidence"}</span>
            </button>
          </form>

          {isLookupLoading && !lookupEvidence && <LoadingSkeleton rows={4} />}

          {!isLookupLoading && lookupError && !lookupEvidence && (
            <ErrorState
              title={
                lookupError.isNotFound
                  ? "Evidence Record Not Found (HTTP 404)"
                  : lookupError.isNetworkUnavailable
                    ? "Backend Connection Unavailable"
                    : `Evidence Lookup Error (${lookupError.code})`
              }
              message={lookupError.message}
            />
          )}

          {lookupEvidence && (
            <EvidenceDetailWorkspace
              evidence={lookupEvidence}
              onUpdated={(updated) => {
                setLookupEvidence(updated);
                void reloadEvidence();
                void reloadSummary();
              }}
              onReloadEvidence={async () => {
                await fetchLookupById(lookupEvidence.id, { preserveExisting: true });
              }}
              showFullPageLink
              headingLevel="h2"
            />
          )}
        </div>
      </Card>

      {/* Entity Evidence Workspace */}
      <Card
        title="Entity Evidence Registry & Review Workspace"
        subtitle="GET /api/v1/evidence/summary • GET /api/v1/evidence • POST /api/v1/evidence/{id}/review"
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
            {/* Protein selector */}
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

            {/* DB-aggregated overview counts */}
            <EvidenceSummaryBar
              summary={summary}
              isLoading={isSummaryLoading}
              error={summaryError}
              onRetry={() => void reloadSummary()}
              activeStatus={verificationStatus}
              activeCategory={claimCategory}
              onSelectStatus={(status) => {
                setVerificationStatus(status);
                setActiveTab("claims");
              }}
              onSelectCategory={(cat) => {
                setClaimCategory(cat);
                setActiveTab("claims");
              }}
            />

            {/* Workspace tabs */}
            <div
              role="tablist"
              aria-label="Evidence workspace sections"
              className="flex items-center gap-2 border-b border-[#1E2127] pb-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "claims"}
                onClick={() => setActiveTab("claims")}
                className={`rounded border px-3 py-1.5 font-mono text-xs transition-colors ${
                  activeTab === "claims"
                    ? "border-[#DFFF00] bg-[#DFFF00]/15 text-[#DFFF00]"
                    : "border-[#262A33] bg-[#0B0B0B] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Evidence Claims
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "runs"}
                onClick={() => setActiveTab("runs")}
                className={`rounded border px-3 py-1.5 font-mono text-xs transition-colors ${
                  activeTab === "runs"
                    ? "border-[#DFFF00] bg-[#DFFF00]/15 text-[#DFFF00]"
                    : "border-[#262A33] bg-[#0B0B0B] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Extraction Runs
              </button>
            </div>

            {activeTab === "runs" ? (
              <ExtractionRunsPanel
                runs={extractionRuns}
                total={extractionRunsTotal}
                limit={EXTRACTION_RUNS_PAGE_SIZE}
                offset={runsOffset}
                isLoading={isRunsLoading}
                error={runsError}
                onRetry={() => void reloadRuns()}
                onOffsetChange={setRunsOffset}
              />
            ) : (
              <div className="space-y-4">
                {/* Category & verification filters */}
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1 text-xs text-zinc-400">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      Claim Category
                    </span>
                    <select
                      aria-label="Filter by claim category"
                      value={claimCategory ?? ""}
                      onChange={(e) =>
                        setClaimCategory((e.target.value as ClaimCategory) || null)
                      }
                      className="h-9 rounded border border-[#282B31] bg-[#0B0B0B] px-2.5 font-mono text-xs text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none"
                    >
                      <option value="">All categories</option>
                      <option value="construct">Construct</option>
                      <option value="mutation">Mutation</option>
                      <option value="expression_host">Expression Host</option>
                      <option value="experimental_condition">Experimental Condition</option>
                      <option value="other">Other</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-zinc-400">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      Verification Status
                    </span>
                    <select
                      aria-label="Filter by verification status"
                      value={verificationStatus ?? ""}
                      onChange={(e) =>
                        setVerificationStatus((e.target.value as VerificationStatus) || null)
                      }
                      className="h-9 rounded border border-[#282B31] bg-[#0B0B0B] px-2.5 font-mono text-xs text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none"
                    >
                      <option value="">All statuses</option>
                      <option value="unverified">Unverified</option>
                      <option value="verified">Verified</option>
                      <option value="rejected">Rejected</option>
                      <option value="disputed">Disputed</option>
                    </select>
                  </label>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setClaimCategory(null);
                        setVerificationStatus(null);
                      }}
                      className="h-9 rounded border border-[#2A2D35] bg-[#15171B] px-3 font-mono text-xs text-zinc-300 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                    >
                      Clear filters
                    </button>
                  )}
                </div>

                {/* Master-Detail Grid */}
                <div className="grid gap-5 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start">
                  {/* Left: Paginated Evidence Claims List */}
                  <div className="space-y-3">
                    {isEvidenceLoading && <LoadingSkeleton rows={4} />}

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
                        title={
                          hasActiveFilters
                            ? "No evidence matches the selected filters"
                            : "No evidence recorded for this protein"
                        }
                        description={
                          hasActiveFilters
                            ? "Try clearing the claim category or verification status filter to inspect all recorded claims."
                            : "Claim-level evidence is extracted by the scientific pipeline. Nothing is fabricated when the repository has no records for this entity."
                        }
                      />
                    )}

                    {!isEvidenceLoading && !evidenceListError && evidenceItems.length > 0 && (
                      <div className="space-y-3">
                        <ul className="space-y-2">
                          {evidenceItems.map((record) => {
                            const isSelected = selectedClaimId === record.id;
                            const isCorrected =
                              record.corrected_payload !== null &&
                              record.corrected_payload !== undefined &&
                              Object.keys(record.corrected_payload).length > 0;
                            const sourceCount = record.source_count ?? 0;

                            return (
                              <li
                                key={record.id}
                                className={`space-y-2 rounded border p-3.5 transition-colors ${
                                  isSelected
                                    ? "border-[#DFFF00]/65 bg-[#121410]"
                                    : "border-[#22252C] bg-[#0B0B0B] hover:border-[#323642]"
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <ClaimCategoryBadge
                                    category={record.claim_category}
                                    fallbackType={record.evidence_type}
                                  />
                                  <VerificationStatusBadge status={record.verification_status} />
                                  {isCorrected && <CorrectedByResearcherBadge />}
                                </div>

                                <p className="text-sm font-medium leading-relaxed text-white">
                                  {record.extracted_claim}
                                </p>

                                {record.source_excerpt && (
                                  <p className="line-clamp-2 text-xs italic text-zinc-400">
                                    &ldquo;{record.source_excerpt}&rdquo;
                                  </p>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-zinc-500">
                                    <span>
                                      Confidence:{" "}
                                      {record.confidence != null
                                        ? record.confidence.toFixed(2)
                                        : "not provided"}
                                    </span>
                                    <span>
                                      {sourceCount} {sourceCount === 1 ? "source" : "sources"}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleSelectClaim(record.id)}
                                      className="rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1 font-mono text-[11px] text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                                    >
                                      Inspect &amp; Review
                                    </button>
                                    <Link
                                      href={`/evidence/${encodeURIComponent(record.id)}`}
                                      className="inline-flex shrink-0 items-center gap-1 rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[#DFFF00] transition-colors hover:bg-[#DFFF00] hover:text-[#050505]"
                                    >
                                      <span>Open evidence</span>
                                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                                    </Link>
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ul>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2127] pt-3">
                          <span className="font-mono text-[11px] text-zinc-500">
                            Showing {firstRow}–{lastRow} of {evidenceTotal}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setOffset((value) => Math.max(0, value - EVIDENCE_PAGE_SIZE))
                              }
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

                  {/* Right: Evidence Detail & Researcher Review Pane */}
                  <div className="min-w-0">
                    {isDetailLoading && !selectedEvidence && <LoadingSkeleton rows={6} />}

                    {!isDetailLoading && detailError && !selectedEvidence && (
                      <ErrorState
                        title={
                          detailError.isNotFound
                            ? "Evidence Record Not Found (HTTP 404)"
                            : `Unable to Load Evidence Detail (${detailError.code})`
                        }
                        message={detailError.message}
                      />
                    )}

                    {!isDetailLoading && !detailError && !selectedEvidence && (
                      <EmptyState
                        badge="Review Pane"
                        title="Select an evidence claim to inspect & review"
                        description="Click 'Inspect & Review' on any claim to audit its supporting paragraph, compare original vs. corrected payloads, or record a verification decision."
                      />
                    )}

                    {selectedEvidence && (
                      <EvidenceDetailWorkspace
                        evidence={selectedEvidence}
                        onUpdated={handleEvidenceUpdated}
                        onReloadEvidence={handleReloadSelectedDetail}
                        showFullPageLink
                        headingLevel="h2"
                      />
                    )}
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
