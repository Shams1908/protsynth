"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ProteinSearch } from "@/components/dashboard/ProteinSearch";
import { ProteinTrendChart } from "@/components/dashboard/ProteinTrendChart";
import { RecentProteins } from "@/components/dashboard/RecentProteins";
import {
  DEMO_AI_INSIGHTS,
  DEMO_DASHBOARD_METRICS,
  DEMO_PROTEIN_CATALOG,
  DEMO_RECENT_SEARCHES,
  findProteinById,
} from "@/data/mock-proteins";
import { ProteinViewer } from "@/features/structure-viewer/ProteinViewer";
import type { ProteinCatalogItem } from "@/types/protsynth";

/**
 * Home Dashboard Split Workstation (`/`).
 *
 * SCROLLING CONTRACT:
 * - Desktop (`lg:`): Occupies 100% of remaining viewport height below the fixed 56px navbar (`lg:h-full lg:overflow-hidden`).
 * - ONLY the left MVP dashboard column (`data-testid="mvp-scroll-panel"`) has `overflow-y-auto`.
 * - The right 3D Protein Viewer panel remains strictly locked in place (`overflow-hidden`).
 */
export function DashboardLayout() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [recentSearches, setRecentSearches] = useState<string[]>(DEMO_RECENT_SEARCHES);
  const [activeProtein, setActiveProtein] = useState<ProteinCatalogItem>(
    DEMO_PROTEIN_CATALOG[0]!
  );
  const [recentlyExplored, setRecentlyExplored] = useState<ProteinCatalogItem[]>(() =>
    DEMO_PROTEIN_CATALOG.slice(0, 3)
  );

  const filteredProteins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return DEMO_PROTEIN_CATALOG;

    return DEMO_PROTEIN_CATALOG.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.pdbId.toLowerCase().includes(q) ||
        item.uniprotId.toLowerCase().includes(q) ||
        item.organism.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  const handleSelectProteinForViewer = (protein: ProteinCatalogItem) => {
    setActiveProtein(protein);
    setRecentlyExplored((prev) => {
      const deduplicated = prev.filter((p) => p.id !== protein.id);
      return [protein, ...deduplicated].slice(0, 4);
    });
  };

  const handleSearchSubmit = (submittedQuery: string) => {
    if (!submittedQuery) return;

    setRecentSearches((prev) => {
      const next = [submittedQuery, ...prev.filter((item) => item !== submittedQuery)];
      return next.slice(0, 6);
    });

    // If query directly matches a known PDB/UniProt ID, load it in 3D or navigate
    const exact = findProteinById(submittedQuery);
    if (exact) {
      handleSelectProteinForViewer(exact);
      return;
    }

    if (filteredProteins.length === 1 && filteredProteins[0]) {
      handleSelectProteinForViewer(filteredProteins[0]);
      return;
    }

    if (filteredProteins.length === 0) {
      router.push(`/explore?q=${encodeURIComponent(submittedQuery)}`);
    }
  };

  return (
    <div className="flex w-full flex-1 flex-col bg-[#050505] lg:h-full lg:flex-row lg:overflow-hidden">
      {/* LEFT PANEL — ONLY SCROLLABLE SECTION ON DESKTOP HOME DASHBOARD */}
      <div
        data-testid="mvp-scroll-panel"
        className="ps-scrollbar flex-1 border-b border-[#1E2025] bg-[#050505] px-5 py-6 sm:px-7 lg:h-full lg:w-1/2 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:pb-24"
      >
        <div className="mx-auto max-w-2xl space-y-6">
          {/* A. Welcome Section */}
          <section className="space-y-4" aria-label="Welcome and Search">
            <div className="inline-flex items-center gap-2 rounded border border-[#262930] bg-[#101010] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-300">
              <span className="h-1.5 w-1.5 rounded-full bg-[#DFFF00]" />
              <span>Scientific Workstation • Demo Mode</span>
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
          </section>

          {/* B. Key Metrics (4 Demo Metric Cards) */}
          <section aria-label="Key Platform Metrics">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {DEMO_DASHBOARD_METRICS.map((metric) => (
                <MetricCard key={metric.id} metric={metric} />
              ))}
            </div>
          </section>

          {/* C. Protein Trends Line Chart */}
          <ProteinTrendChart />

          {/* D. Top Proteins */}
          <RecentProteins
            proteins={filteredProteins}
            activeProteinId={activeProtein.id}
            onSelectForViewer={handleSelectProteinForViewer}
          />

          {/* E. Additional MVP Sections */}
          <DashboardSidebar
            recentSearches={recentSearches}
            recentlyExplored={recentlyExplored}
            aiInsights={DEMO_AI_INSIGHTS}
            onApplyRecentSearch={(term) => {
              setSearchQuery(term);
              const found = findProteinById(term);
              if (found) handleSelectProteinForViewer(found);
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
        <ProteinViewer
          protein={activeProtein}
          navigateOnModelClick={true}
          showTopInfoChip={true}
        />
      </div>
    </div>
  );
}
