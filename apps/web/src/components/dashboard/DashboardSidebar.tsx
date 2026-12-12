"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, Clock, Compass, FolderKanban, Sparkles } from "lucide-react";

import type { Protein } from "@/types/api";
import type { AiInsightPreview } from "@/types/protsynth";

interface DashboardSidebarProps {
  recentSearches: string[];
  recentlyExplored: Protein[];
  aiInsights: AiInsightPreview[];
  onApplyRecentSearch: (searchTerm: string) => void;
  onSelectProtein: (protein: Protein) => void;
}

/**
 * Additional MVP Dashboard Sections rendered within the left scrollable column:
 * - Recent searches (session queries)
 * - Recently explored persisted proteins (from live API records)
 * - AI-generated insights preview (explicitly badged MOCK SYNTHESIS until AI endpoints exist)
 * - Quick access to Explore, Dossiers, and Analytics
 */
export function DashboardSidebar({
  recentSearches,
  recentlyExplored,
  aiInsights,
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

      {/* AI-Generated Insights Preview (Retained UI Demo until AI endpoint exists) */}
      <section className="ps-panel rounded p-4 sm:p-5" aria-label="AI-Generated Insights Preview">
        <div className="flex items-center justify-between border-b border-[#1E2025] pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#DFFF00]" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-wide text-white">
              AI-Generated Insights Preview
            </h2>
          </div>
          <span className="rounded border border-[#DFFF00]/30 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#DFFF00]">
            UI DEMO • NO AI ENDPOINT YET
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {aiInsights.map((insight) => (
            <article
              key={insight.id}
              className="flex flex-col justify-between rounded border border-[#22252B] bg-[#0B0B0B] p-3.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold text-[#00E5FF]">
                    DEMO {insight.pdbId} • {insight.category}
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    Conf: {Math.round(insight.confidence * 100)}%
                  </span>
                </div>
                <h3 className="mt-1.5 text-xs font-semibold text-zinc-100">
                  {insight.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  {insight.summary}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-[#191B20] pt-2">
                <Link
                  href="/dossiers"
                  className="font-mono text-[10px] text-zinc-300 hover:text-[#DFFF00]"
                >
                  Research Dossiers →
                </Link>
                <Link
                  href="/chat"
                  className="font-mono text-[10px] text-[#DFFF00] hover:underline"
                >
                  Open AI Chat
                </Link>
              </div>
            </article>
          ))}
        </div>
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
                Telemetry & benchmarks
              </span>
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-[#00E5FF]" />
        </Link>
      </section>
    </div>
  );
}
