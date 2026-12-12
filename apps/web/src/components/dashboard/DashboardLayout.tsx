"use client";

import { useEffect, useMemo, useState } from "react";

import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ProteinSearch } from "@/components/dashboard/ProteinSearch";
import { ProteinTrendChart } from "@/components/dashboard/ProteinTrendChart";
import { RecentProteins } from "@/components/dashboard/RecentProteins";
import {
  DEMO_AI_INSIGHTS,
  DEMO_DASHBOARD_METRICS,
  DEMO_PROTEIN_CATALOG,
} from "@/data/mock-proteins";
import { mapBackendProteinToViewerTarget } from "@/features/proteins/api/protein-api";
import { SearchResultsPanel } from "@/features/proteins/components/SearchResultsPanel";
import { useProteinSearch } from "@/features/proteins/hooks/useProteinSearch";
import { useProteins } from "@/features/proteins/hooks/useProteins";
import { ProteinViewer } from "@/features/structure-viewer/ProteinViewer";
import type { Protein } from "@/types/api";
import type { DashboardMetric, ProteinCatalogItem } from "@/types/protsynth";

/**
 * Home Dashboard Split Workstation (`/`).
 *
 * Connected to real FastAPI endpoints:
 * - `GET /api/v1/proteins` via `useProteins()` for the Repository Proteins list & live count.
 * - `POST /api/v1/proteins/search` via `useProteinSearch()` for search submission, strictly
 *   separating internal DB matches from external candidates.
 *
 * SCROLLING CONTRACT PRESERVED:
 * - ONLY the left MVP dashboard column (`data-testid="mvp-scroll-panel"`) has `lg:overflow-y-auto`.
 * - Fixed navbar, right 3D viewer, and bottom-left chat shortcut remain locked.
 */
export function DashboardLayout() {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [recentSearches, setRecentSearches] = useState<string[]>([
    "P69905",
    "P04637",
    "Hemoglobin",
  ]);

  const {
    proteins,
    total,
    isLoading: isProteinsLoading,
    error: proteinsError,
    hasFetched,
    refresh: refreshProteins,
  } = useProteins({ limit: 20, offset: 0 });

  const {
    internalMatches,
    externalCandidates,
    lastQuery,
    isSearching,
    searchError,
    executeSearch,
    clearSearch,
  } = useProteinSearch();

  const [selectedBackendProtein, setSelectedBackendProtein] = useState<Protein | null>(
    null
  );
  const [recentlyExplored, setRecentlyExplored] = useState<Protein[]>([]);

  // Automatically focus the first real persisted protein in the 3D viewer when available
  useEffect(() => {
    if (!selectedBackendProtein && proteins.length > 0 && proteins[0]) {
      setSelectedBackendProtein(proteins[0]);
      setRecentlyExplored(proteins.slice(0, 3));
    }
  }, [proteins, selectedBackendProtein]);

  const isShowcaseDemo3D = selectedBackendProtein === null;

  const activeViewerTarget: ProteinCatalogItem = useMemo(() => {
    if (selectedBackendProtein) {
      return mapBackendProteinToViewerTarget(selectedBackendProtein);
    }
    // Clearly labeled 3D showcase model when no DB protein is selected/persisted yet
    return DEMO_PROTEIN_CATALOG[0]!;
  }, [selectedBackendProtein]);

  // Enrich the first metric card with real backend total when `GET /api/v1/proteins` succeeds
  const dashboardMetrics: DashboardMetric[] = useMemo(() => {
    if (!hasFetched || proteinsError) {
      return DEMO_DASHBOARD_METRICS;
    }
    const [first, ...rest] = DEMO_DASHBOARD_METRICS;
    if (!first) return DEMO_DASHBOARD_METRICS;
    return [
      {
        ...first,
        label: "Proteins in Repository",
        value: total.toLocaleString(),
        delta: "LIVE DB",
        deltaPositive: true,
        subtitle: "GET /api/v1/proteins • Persisted count",
        isDemo: false,
      },
      ...rest,
    ];
  }, [hasFetched, proteinsError, total]);

  const handleSelectProteinForViewer = (protein: Protein) => {
    setSelectedBackendProtein(protein);
    setRecentlyExplored((prev) => {
      const deduped = prev.filter((item) => item.id !== protein.id);
      return [protein, ...deduped].slice(0, 4);
    });
  };

  const handleSearchSubmit = (submittedQuery: string) => {
    if (!submittedQuery) return;
    setRecentSearches((prev) =>
      [submittedQuery, ...prev.filter((q) => q !== submittedQuery)].slice(0, 6)
    );
    void executeSearch({ query: submittedQuery, limit: 20, offset: 0 });
  };

  return (
    <div className="flex w-full flex-1 flex-col bg-[#050505] lg:h-full lg:flex-row lg:overflow-hidden">
      {/* LEFT PANEL — ONLY SCROLLABLE SECTION ON DESKTOP HOME DASHBOARD */}
      <div
        data-testid="mvp-scroll-panel"
        className="ps-scrollbar flex-1 border-b border-[#1E2025] bg-[#050505] px-5 py-6 sm:px-7 lg:h-full lg:w-1/2 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:pb-24"
      >
        <div className="mx-auto max-w-2xl space-y-6">
          {/* A. Welcome & Live Search Section */}
          <section className="space-y-4" aria-label="Welcome and Search">
            <div className="inline-flex items-center gap-2 rounded border border-[#262930] bg-[#101010] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-300">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  proteinsError ? "bg-rose-400" : "bg-[#DFFF00]"
                }`}
              />
              <span>
                {proteinsError
                  ? "Scientific Workstation • Backend Disconnected"
                  : "Scientific Workstation • API Connected"}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Explore Proteins with AI-Powered Insights
              </h1>
              <p className="mt-1.5 font-mono text-xs uppercase tracking-[0.2em] text-[#DFFF00] sm:text-sm">
                Visualize. Understand. Discover.
              </p>
            </div>

            <ProteinSearch
              query={searchQuery}
              onQueryChange={setSearchQuery}
              onSearchSubmit={handleSearchSubmit}
            />

            {/* Live Search Results (Separates Internal DB Matches vs External Candidates) */}
            <SearchResultsPanel
              query={lastQuery}
              internalMatches={internalMatches}
              externalCandidates={externalCandidates}
              isSearching={isSearching}
              searchError={searchError}
              onClear={clearSearch}
            />
          </section>

          {/* B. Key Metrics */}
          <section aria-label="Key Platform Metrics">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {dashboardMetrics.map((metric) => (
                <MetricCard key={metric.id} metric={metric} />
              ))}
            </div>
          </section>

          {/* C. Protein Trends Line Chart (UI Demo Analytics) */}
          <ProteinTrendChart />

          {/* D. Persisted Repository Proteins (Live GET /api/v1/proteins) */}
          <RecentProteins
            proteins={proteins}
            total={total}
            isLoading={isProteinsLoading}
            error={proteinsError}
            activeViewerId={selectedBackendProtein?.id ?? ""}
            onRefresh={() => void refreshProteins()}
            onSelectForViewer={handleSelectProteinForViewer}
          />

          {/* E. Additional MVP Sections */}
          <DashboardSidebar
            recentSearches={recentSearches}
            recentlyExplored={recentlyExplored}
            aiInsights={DEMO_AI_INSIGHTS}
            onApplyRecentSearch={(term) => {
              setSearchQuery(term);
              void executeSearch({ query: term, limit: 20, offset: 0 });
            }}
            onSelectProtein={handleSelectProteinForViewer}
          />
        </div>
      </div>

      {/* RIGHT PANEL — LOCKED 3D PROTEIN VIEWER IN PURE CHROME BLACK SPACE */}
      <div
        data-testid="locked-3d-viewer-panel"
        className="relative h-[480px] w-full shrink-0 bg-[#050505] lg:h-full lg:w-1/2 lg:overflow-hidden"
      >
        {isShowcaseDemo3D && (
          <div className="pointer-events-none absolute bottom-4 left-4 z-30 rounded border border-[#DFFF00]/35 bg-[#0A0A0A]/90 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#DFFF00] backdrop-blur-sm">
            3D Showcase Demo (4HHB) • Select a DB protein to switch
          </div>
        )}
        <ProteinViewer
          protein={activeViewerTarget}
          navigateOnModelClick={!isShowcaseDemo3D}
          showTopInfoChip={true}
        />
      </div>
    </div>
  );
}
