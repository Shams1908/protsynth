"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, Clock, Compass, FolderKanban, RefreshCw, Sparkles } from "lucide-react";

import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import type { ApiClientError } from "@/lib/api/errors";
import type { Protein, ReviewItem, ReviewStatus, SupportStatus } from "@/types/api";

interface DashboardSidebarProps {
  recentSearches: string[];
  recentlyExplored: Protein[];
  findings: ReviewItem[];
  findingsTotal: number;
  isFindingsLoading: boolean;
  findingsError: ApiClientError | null;
  onRefreshFindings: () => void;
  onApplyRecentSearch: (searchTerm: string) => void;
  onSelectProtein: (protein: Protein) => void;
}

const SUPPORT_BADGE_STYLES: Record<SupportStatus, string> = {
  unassessed: "border-[#2A2D34] bg-[#15171B] text-zinc-400",
  supported: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  contradicted: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  insufficient: "border-amber-500/40 bg-amber-500/10 text-amber-200",
};

const REVIEW_BADGE_STYLES: Record<ReviewStatus, string> = {
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  approved: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  rejected: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  revised: "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]",
};

/**
 * Additional MVP Dashboard Sections rendered within the left scrollable column:
 * - Recent searches (session-only queries, starts empty)
 * - Recently explored persisted proteins (from live API records)
 * - Recent persisted synthesis findings (`GET /api/v1/reviews`) with neutral
 *   SYNTHESIS FINDING, support_status, and review_status badges (never fake confidence %)
 * - Quick access to Explore, Dossiers, and Analytics
 */
export function DashboardSidebar({
  recentSearches,
  recentlyExplored,
  findings,
  findingsTotal,
  isFindingsLoading,
  findingsError,
  onRefreshFindings,
  onApplyRecentSearch,
  onSelectProtein,
}: DashboardSidebarProps) {
  return (
    <div className="space-y-5">
      {/* Recent Searches & Recently Explored Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Recent Searches */}
        <section className="ps-panel rounded p-4" aria-label="Recent Searches">
          <div className="flex items-center justify-between border-b border-[#1E2025] pb-2.5">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                Recent Searches
              </h2>
            </div>
            <span className="font-mono text-[9px] text-zinc-500">SESSION</span>
          </div>

          {recentSearches.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">
              Submit a search query above to populate your session search history.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {recentSearches.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onApplyRecentSearch(term)}
                  className="rounded border border-[#262930] bg-[#0B0B0B] px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition-colors hover:border-[#DFFF00]/45 hover:text-[#DFFF00]"
                >
                  {term}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recently Explored Persisted Proteins */}
        <section className="ps-panel rounded p-4" aria-label="Recently Explored Proteins">
          <div className="flex items-center justify-between border-b border-[#1E2025] pb-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Recently Explored
            </h2>
            <span className="font-mono text-[9px] text-[#00E5FF]">LIVE SESSION</span>
          </div>

          {recentlyExplored.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">
              No persisted database proteins explored in this session yet.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {recentlyExplored.slice(0, 3).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded border border-[#1E2026] bg-[#0B0B0B] px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProtein(item)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-xs font-medium text-zinc-200 hover:text-[#DFFF00]">
                      {item.name}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {item.accession} •{" "}
                      {item.sequence_length !== null ? `${item.sequence_length} aa` : item.source}
                    </span>
                  </button>
                  <Link
                    href={`/protein/${encodeURIComponent(item.id)}`}
                    className="shrink-0 font-mono text-[10px] text-[#00E5FF] hover:underline"
                  >
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recent Persisted Synthesis Findings (`GET /api/v1/reviews`) */}
      <section className="ps-panel rounded p-4 sm:p-5" aria-label="Recent Synthesis Findings">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2025] pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#DFFF00]" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Recent Synthesis Findings
            </h2>
            <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#00E5FF]">
              LIVE API • {findingsTotal}
            </span>
          </div>
          <Link
            href="/review"
            className="font-mono text-xs text-[#DFFF00] hover:underline"
          >
            Review Queue →
          </Link>
        </div>

        {isFindingsLoading && (
          <div className="mt-3">
            <LoadingSkeleton rows={2} />
          </div>
        )}

        {!isFindingsLoading && findingsError && (
          <div className="mt-3 space-y-3">
            <ErrorState
              title={`Findings Unavailable (${findingsError.code})`}
              message={findingsError.message}
            />
            <button
              type="button"
              onClick={onRefreshFindings}
              className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Retry Findings</span>
            </button>
          </div>
        )}

        {!isFindingsLoading && !findingsError && findings.length === 0 && (
          <div className="mt-3 rounded border border-dashed border-[#272A30] bg-[#0B0B0B] px-4 py-6 text-center">
            <p className="text-xs font-semibold text-zinc-200">
              No persisted synthesis findings yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-[11px] text-zinc-400">
              Run evidence-grounded synthesis in the Copilot to generate traceable findings for
              human review.
            </p>
            <div className="mt-3">
              <Link
                href="/copilot"
                className="inline-flex items-center gap-1 rounded border border-[#DFFF00]/55 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
              >
                <span>Open Copilot</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}

        {!isFindingsLoading && !findingsError && findings.length > 0 && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {findings.map((finding) => {
              const citationCount = finding.citations?.length ?? 0;
              return (
                <article
                  key={finding.finding_id}
                  className="flex flex-col justify-between rounded border border-[#22252B] bg-[#0B0B0B] p-3.5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#DFFF00]">
                        SYNTHESIS FINDING
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${SUPPORT_BADGE_STYLES[finding.support_status]}`}
                      >
                        support: {finding.support_status}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${REVIEW_BADGE_STYLES[finding.review_status]}`}
                      >
                        review: {finding.review_status}
                      </span>
                    </div>

                    <p className="mt-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      {finding.finding_type}
                    </p>
                    <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-zinc-200">
                      {finding.statement}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#191B20] pt-2 font-mono text-[10px]">
                    <span className="text-zinc-500">
                      {citationCount} {citationCount === 1 ? "citation" : "citations"}
                    </span>
                    <Link
                      href={`/review?finding=${encodeURIComponent(finding.finding_id)}`}
                      className="text-[#00E5FF] hover:underline"
                    >
                      Review finding →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Access to Explore, Dossiers & Analytics */}
      <section aria-label="Quick Workstation Access" className="grid gap-3 sm:grid-cols-3">
        <Link
          href="/explore"
          className="ps-panel ps-panel-hover group flex items-center justify-between rounded p-3.5"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#2A2D34] bg-[#0B0B0B] text-[#DFFF00]">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-xs font-semibold text-white group-hover:text-[#DFFF00]">
                Explore & Ingest
              </span>
              <span className="block text-[10px] text-zinc-400">
                Search & ingest proteins
              </span>
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-[#DFFF00]" />
        </Link>

        <Link
          href="/dossiers"
          className="ps-panel ps-panel-hover group flex items-center justify-between rounded p-3.5"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#2A2D34] bg-[#0B0B0B] text-[#A855F7]">
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-xs font-semibold text-white group-hover:text-[#A855F7]">
                Dossiers
              </span>
              <span className="block text-[10px] text-zinc-400">
                Evidence sets & questions
              </span>
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-[#A855F7]" />
        </Link>

        <Link
          href="/analytics"
          className="ps-panel ps-panel-hover group flex items-center justify-between rounded p-3.5"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#2A2D34] bg-[#0B0B0B] text-[#00E5FF]">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-xs font-semibold text-white group-hover:text-[#00E5FF]">
                Analytics
              </span>
              <span className="block text-[10px] text-zinc-400">
                Grouped DB distributions
              </span>
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-[#00E5FF]" />
        </Link>
      </section>
    </div>
  );
}
