"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Box, RefreshCw } from "lucide-react";

import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ProteinSearch } from "@/components/dashboard/ProteinSearch";
import { RecentProteins } from "@/components/dashboard/RecentProteins";
import { RepositoryDistributions } from "@/components/dashboard/RepositoryDistributions";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useAnalyticsOverview } from "@/features/analytics/hooks/useAnalyticsOverview";
import { useDashboardSummary } from "@/features/dashboard/hooks/useDashboardSummary";
import { SearchResultsPanel } from "@/features/proteins/components/SearchResultsPanel";
import { useProteinSearch } from "@/features/proteins/hooks/useProteinSearch";
import { useProteins } from "@/features/proteins/hooks/useProteins";
import { useRecentFindings } from "@/features/review/hooks/useRecentFindings";
import {
  ProteinViewer,
  type CoordinatesLoader,
  type ViewerProteinMetadata,
} from "@/features/structure-viewer/ProteinViewer";
import { fetchStructureCoordinates } from "@/features/structures/api/structure-api";
import { useStructures } from "@/features/structures/hooks/useStructures";
import type { Protein } from "@/types/api";
import type { DashboardMetric } from "@/types/protsynth";

/**
 * Home Dashboard Split Workstation (`/`).
 *
 * Connected strictly to real FastAPI endpoints (zero demo/synthetic fallbacks):
 * - `GET /api/v1/dashboard/summary` via `useDashboardSummary()` for KPI counts.
 * - `GET /api/v1/analytics/overview` via `useAnalyticsOverview()` for grouped distributions.
 * - `GET /api/v1/proteins` via `useProteins()` for the Repository Proteins list.
 * - `POST /api/v1/proteins/search` via `useProteinSearch()` for live search.
 * - `GET /api/v1/reviews` via `useRecentFindings()` for persisted synthesis findings.
 * - `GET /api/v1/structures` + `GET /api/v1/structures/{id}/coordinates` for real 3D coordinates.
 *
 * SCROLLING CONTRACT PRESERVED:
 * - ONLY the left MVP dashboard column (`data-testid="mvp-scroll-panel"`) has `lg:overflow-y-auto`.
 * - Fixed navbar, right 3D viewer (`data-testid="locked-3d-viewer-panel"`), and bottom-left chat shortcut remain locked.
 */
export function DashboardLayout() {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const {
    summary,
    isLoading: isSummaryLoading,
    error: summaryError,
    refresh: refreshSummary,
  } = useDashboardSummary();

  const {
    overview,
    isLoading: isAnalyticsLoading,
    error: analyticsError,
    refresh: refreshAnalytics,
  } = useAnalyticsOverview();

  const {
    proteins,
    total,
    isLoading: isProteinsLoading,
    error: proteinsError,
    refresh: refreshProteins,
  } = useProteins({ limit: 20, offset: 0 });

  const {
    findings,
    total: findingsTotal,
    isLoading: isFindingsLoading,
    error: findingsError,
    refresh: refreshFindings,
  } = useRecentFindings(4);

  const {
    internalMatches,
    externalCandidates,
    lastQuery,
    isSearching,
    searchError,
    executeSearch,
    clearSearch,
  } = useProteinSearch();

  const [selectedBackendProtein, setSelectedBackendProtein] = useState<Protein | null>(null);
  const [recentlyExplored, setRecentlyExplored] = useState<Protein[]>([]);

  // Automatically focus the first real persisted protein when available
  useEffect(() => {
    if (!selectedBackendProtein && proteins.length > 0 && proteins[0]) {
      setSelectedBackendProtein(proteins[0]);
      setRecentlyExplored(proteins.slice(0, 3));
    }
  }, [proteins, selectedBackendProtein]);

  // Persisted 3D structures for the selected protein
  const {
    structures,
    isLoading: isStructuresLoading,
    error: structuresError,
    reload: reloadStructures,
  } = useStructures(selectedBackendProtein?.id ?? null, 20, 0);

  const activeStructure = useMemo(() => {
    if (!selectedBackendProtein) return null;
    return (
      structures.find(
        (item) => item.protein_id === selectedBackendProtein.id && Boolean(item.pdb_id)
      ) ?? null
    );
  }, [structures, selectedBackendProtein]);

  const activeViewerMetadata = useMemo<ViewerProteinMetadata | null>(() => {
    if (!selectedBackendProtein || !activeStructure || !activeStructure.pdb_id) {
      return null;
    }
    return {
      id: selectedBackendProtein.id,
      pdbId: activeStructure.pdb_id,
      name: selectedBackendProtein.name,
      shortName: selectedBackendProtein.gene_names[0]
        ? `${selectedBackendProtein.gene_names[0]} (${selectedBackendProtein.accession})`
        : activeStructure.pdb_id,
      organism: selectedBackendProtein.organism ?? "Organism not provided",
      experimentalMethod:
        activeStructure.experimental_method ?? activeStructure.structure_type,
      resolutionAngstrom: activeStructure.resolution,
      structureType: activeStructure.structure_type,
      functionSummary: `Persisted ${activeStructure.structure_type} structure ${activeStructure.pdb_id} for ${selectedBackendProtein.name}.`,
      chains: [],
    };
  }, [selectedBackendProtein, activeStructure]);

  const loadCoordinates = useCallback<CoordinatesLoader>(async () => {
    if (!activeStructure || !selectedBackendProtein) {
      throw new Error("No persisted structure is selected.");
    }
    const coordinates = await fetchStructureCoordinates(activeStructure.id);
    if (coordinates.structure_id !== activeStructure.id) {
      throw new Error(
        `Coordinate payload structure_id mismatch: expected ${activeStructure.id}, received ${coordinates.structure_id}.`
      );
    }
    if (coordinates.protein_id !== selectedBackendProtein.id) {
      throw new Error(
        `Coordinate payload protein_id mismatch: expected ${selectedBackendProtein.id}, received ${coordinates.protein_id}.`
      );
    }
    if (coordinates.pdb_id !== activeStructure.pdb_id) {
      throw new Error(
        `Coordinate payload pdb_id mismatch: expected ${activeStructure.pdb_id}, received ${coordinates.pdb_id}.`
      );
    }
    return {
      pdbText: coordinates.coordinates,
      sourceLabel: `${coordinates.source} via ProtSynth API • ${coordinates.pdb_id}`,
    };
  }, [activeStructure, selectedBackendProtein]);

  // Real KPI cards strictly from `GET /api/v1/dashboard/summary`
  const dashboardMetrics = useMemo<DashboardMetric[] | null>(() => {
    if (!summary) return null;
    return [
      {
        id: "persisted-proteins",
        label: "Persisted Proteins",
        value: summary.counts.proteins.toLocaleString(),
        delta: "",
        deltaPositive: false,
        subtitle: "GET /api/v1/dashboard/summary • counts.proteins",
        isDemo: false,
      },
      {
        id: "persisted-structures",
        label: "Persisted Structures",
        value: summary.counts.structures.toLocaleString(),
        delta: "",
        deltaPositive: false,
        subtitle: "GET /api/v1/dashboard/summary • counts.structures",
        isDemo: false,
      },
      {
        id: "evidence-claims",
        label: "Evidence Claims",
        value: summary.counts.evidence.toLocaleString(),
        delta: "",
        deltaPositive: false,
        subtitle: "GET /api/v1/dashboard/summary • counts.evidence",
        isDemo: false,
      },
      {
        id: "research-dossiers",
        label: "Research Dossiers",
        value: summary.counts.dossiers.toLocaleString(),
        delta: "",
        deltaPositive: false,
        subtitle: "GET /api/v1/dashboard/summary • counts.dossiers",
        isDemo: false,
      },
    ];
  }, [summary]);

  const handleSelectProteinForViewer = (protein: Protein) => {
    setSelectedBackendProtein(protein);
    setRecentlyExplored((prev) => {
      const deduped = prev.filter((item) => item.id !== protein.id);
      return [protein, ...deduped].slice(0, 4);
    });
  };

  const handleSearchSubmit = (submittedQuery: string) => {
    const trimmed = submittedQuery.trim();
    if (!trimmed) return;
    setRecentSearches((prev) =>
      [trimmed, ...prev.filter((q) => q !== trimmed)].slice(0, 6)
    );
    void executeSearch({ query: trimmed, limit: 20, offset: 0 });
  };

  const coreStatuses = [
    { loading: isSummaryLoading, error: summaryError },
    { loading: isProteinsLoading, error: proteinsError },
    { loading: isAnalyticsLoading, error: analyticsError },
    { loading: isFindingsLoading, error: findingsError },
  ];
  const failedCoreCount = coreStatuses.filter((s) => Boolean(s.error)).length;
  const anyCoreLoading = coreStatuses.some((s) => s.loading);

  const connectionState: "connected" | "partial" | "disconnected" | "checking" = anyCoreLoading
    ? "checking"
    : failedCoreCount === coreStatuses.length
      ? "disconnected"
      : failedCoreCount > 0
        ? "partial"
        : "connected";

  const connectionLabel =
    connectionState === "disconnected"
      ? "Scientific Workstation • Backend Disconnected"
      : connectionState === "partial"
        ? "Scientific Workstation • API Partially Available"
        : connectionState === "checking"
          ? "Scientific Workstation • Checking API..."
          : "Scientific Workstation • API Connected";

  const connectionDotClass =
    connectionState === "disconnected"
      ? "bg-rose-400"
      : connectionState === "partial"
        ? "bg-amber-400"
        : connectionState === "checking"
          ? "bg-zinc-400 animate-pulse"
          : "bg-[#DFFF00]";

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
              <span className={`h-1.5 w-1.5 rounded-full ${connectionDotClass}`} />
              <span>{connectionLabel}</span>
            </div>

            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Explore Proteins with Evidence-Grounded Intelligence
              </h1>
              <p className="mt-1.5 font-mono text-xs uppercase tracking-[0.2em] text-[#DFFF00] sm:text-sm">
                Visualize. Verify. Discover.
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

          {/* B. Key Platform Metrics (`GET /api/v1/dashboard/summary`) */}
          <section aria-label="Key Platform Metrics">
            {isSummaryLoading && !summary && <LoadingSkeleton rows={2} />}

            {!isSummaryLoading && summaryError && (
              <div className="space-y-3">
                <ErrorState
                  title={`Dashboard Summary Unavailable (${summaryError.code})`}
                  message={summaryError.message}
                />
                <button
                  type="button"
                  onClick={() => void refreshSummary()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Retry Summary</span>
                </button>
              </div>
            )}

            {!summaryError && dashboardMetrics && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {dashboardMetrics.map((metric) => (
                  <MetricCard key={metric.id} metric={metric} />
                ))}
              </div>
            )}
          </section>

          {/* C. Repository Distributions (`GET /api/v1/analytics/overview`) */}
          <RepositoryDistributions
            overview={overview}
            isLoading={isAnalyticsLoading}
            error={analyticsError}
            onRefresh={() => void refreshAnalytics()}
          />

          {/* D. Persisted Repository Proteins (`GET /api/v1/proteins`) */}
          <RecentProteins
            proteins={proteins}
            total={total}
            isLoading={isProteinsLoading}
            error={proteinsError}
            activeViewerId={selectedBackendProtein?.id ?? ""}
            onRefresh={() => void refreshProteins()}
            onSelectForViewer={handleSelectProteinForViewer}
          />

          {/* E. Session History & Persisted Synthesis Findings (`GET /api/v1/reviews`) */}
          <DashboardSidebar
            recentSearches={recentSearches}
            recentlyExplored={recentlyExplored}
            findings={findings}
            findingsTotal={findingsTotal}
            isFindingsLoading={isFindingsLoading}
            findingsError={findingsError}
            onRefreshFindings={() => void refreshFindings()}
            onApplyRecentSearch={(term) => {
              setSearchQuery(term);
              void executeSearch({ query: term, limit: 20, offset: 0 });
            }}
            onSelectProtein={handleSelectProteinForViewer}
          />
        </div>
      </div>

      {/* RIGHT PANEL — LOCKED 3D PROTEIN VIEWER (REAL PERSISTED STRUCTURES ONLY) */}
      <div
        data-testid="locked-3d-viewer-panel"
        className="relative flex h-[480px] w-full shrink-0 flex-col justify-center bg-[#050505] lg:h-full lg:w-1/2 lg:overflow-hidden"
      >
        {selectedBackendProtein && isStructuresLoading && (
          <div className="mx-auto w-full max-w-md px-6" aria-label="Loading persisted structures">
            <LoadingSkeleton rows={4} />
          </div>
        )}

        {selectedBackendProtein && !isStructuresLoading && structuresError && (
          <div className="mx-auto w-full max-w-md space-y-3 px-6">
            <ErrorState
              title={`Unable to Load Structures (${structuresError.code})`}
              message={structuresError.message}
            />
            <button
              type="button"
              onClick={() => void reloadStructures()}
              className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-3 py-1.5 font-mono text-xs text-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Retry Structures</span>
            </button>
          </div>
        )}

        {activeViewerMetadata &&
          activeStructure &&
          selectedBackendProtein &&
          !isStructuresLoading &&
          !structuresError && (
            <ProteinViewer
              key={`${selectedBackendProtein.id}:${activeStructure.id}`}
              protein={activeViewerMetadata}
              loadCoordinates={loadCoordinates}
              navigateOnModelClick={true}
              showTopInfoChip={true}
            />
          )}

        {(!selectedBackendProtein ||
          (!isStructuresLoading && !structuresError && !activeViewerMetadata)) && (
          <div className="mx-auto w-full max-w-md space-y-4 px-6">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded border border-[#242830] bg-[#0D0F13] text-zinc-400">
              <Box className="h-5 w-5" aria-hidden="true" />
            </div>
            <EmptyState
              badge="No Persisted Structure"
              title={
                selectedBackendProtein
                  ? `No persisted 3D structure for ${selectedBackendProtein.accession}`
                  : "No persisted 3D structure selected"
              }
              description={
                selectedBackendProtein
                  ? "This protein has no linked persisted PDB structure record yet. Synthetic placeholder coordinates are not shown."
                  : "Ingest a protein and link a persisted structure record to inspect real coordinates in the 3D viewer."
              }
            />
            <div className="flex flex-wrap justify-center gap-2">
              <Link
                href={
                  selectedBackendProtein
                    ? `/structures?protein_id=${encodeURIComponent(selectedBackendProtein.id)}`
                    : "/structures"
                }
                className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
              >
                <span>Open Structure Laboratory</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              {!selectedBackendProtein && (
                <Link
                  href="/explore"
                  className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#14161A] px-4 py-2 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                >
                  <span>Explore & Ingest</span>
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
