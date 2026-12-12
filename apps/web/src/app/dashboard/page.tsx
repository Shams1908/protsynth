"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Compass, Dna, FileSearch, RefreshCw } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { DashboardCounts, DashboardSummary } from "@/types/api";

const METRICS: ReadonlyArray<{ key: keyof DashboardCounts; label: string; href: string }> = [
  { key: "proteins", label: "Persisted Proteins", href: "/proteins" },
  { key: "dossiers", label: "Research Dossiers", href: "/dossiers" },
  { key: "evidence", label: "Evidence Records", href: "/evidence" },
  { key: "structures", label: "Structures", href: "/structures" },
];

const SHORTCUTS = [
  { href: "/explore", label: "Explore & Ingest", icon: Compass },
  { href: "/proteins", label: "Protein Registry", icon: Dna },
  { href: "/dossiers", label: "Dossiers", icon: BookOpen },
  { href: "/evidence", label: "Evidence", icon: FileSearch },
];

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

/**
 * Operational dashboard (`/dashboard`).
 *
 * Shows persisted ProtSynth counts and recent activity from
 * `GET /api/v1/dashboard/summary`. Every value is a real database aggregate;
 * no demo numbers or placeholder activity are displayed.
 */
export default function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    apiClient
      .getDashboardSummary()
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSummary(null);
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
  }, [reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);

  return (
    <div className="space-y-6 pb-12">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E2127] pb-5">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
            Operational Dashboard • Live
          </span>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">Platform Overview</h1>
          <p className="mt-1 max-w-3xl text-sm text-zinc-400">
            Current state of persisted ProtSynth records. All numbers are database-derived; nothing
            is fabricated.
          </p>
        </div>
        <Link
          href="/explore"
          className="rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
        >
          Search &amp; Ingest
        </Link>
      </header>

      {error && (
        <div className="space-y-3">
          <ErrorState title="Unable to load the dashboard summary" message={error} />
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

      {!error && loading && <LoadingSkeleton rows={6} />}

      {!error && !loading && summary && (
        <>
          {/* Overview metric tiles */}
          <section aria-label="Overview metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {METRICS.map((metric) => (
              <Link
                key={metric.key}
                href={metric.href}
                className="ps-panel ps-panel-hover flex flex-col justify-between rounded p-4"
              >
                <span className="text-xs font-medium tracking-wide text-zinc-400">
                  {metric.label}
                </span>
                <span className="mt-3 font-mono text-2xl font-semibold tracking-tight text-white">
                  {summary.counts[metric.key]}
                </span>
                <span className="mt-2 font-mono text-[10px] text-zinc-500">persisted records</span>
              </Link>
            ))}
          </section>

          {/* Shortcuts */}
          <section aria-label="Shortcuts" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SHORTCUTS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="ps-panel ps-panel-hover group flex items-center gap-3 rounded p-4"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded border border-[#2A2D34] bg-[#0B0B0B] text-[#DFFF00]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="flex-1 text-xs font-semibold text-white group-hover:text-[#DFFF00]">
                  {label}
                </span>
                <ArrowUpRight className="h-4 w-4 text-zinc-500 group-hover:text-[#DFFF00]" aria-hidden="true" />
              </Link>
            ))}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Recently added proteins */}
            <Card
              title="Recently Added Proteins"
              subtitle={`Created in the last ${summary.recent_window_days} days`}
            >
              {summary.recent_proteins.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No proteins were added in the last {summary.recent_window_days} days.
                </p>
              ) : (
                <ul className="divide-y divide-[#1A1C20]">
                  {summary.recent_proteins.map((protein) => (
                    <li key={protein.id}>
                      <Link
                        href={`/protein/${encodeURIComponent(protein.id)}`}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 transition-colors hover:text-[#DFFF00]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#DFFF00]">
                            {protein.accession}
                          </span>
                          <span className="truncate text-xs font-medium text-zinc-100">
                            {protein.name}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {protein.organism ?? "Organism not provided"} • {formatDate(protein.created_at)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Recently updated dossiers */}
            <Card
              title="Recently Updated Dossiers"
              subtitle={`Updated in the last ${summary.recent_window_days} days`}
            >
              {summary.recent_dossiers.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No dossiers were updated in the last {summary.recent_window_days} days.
                </p>
              ) : (
                <ul className="divide-y divide-[#1A1C20]">
                  {summary.recent_dossiers.map((dossier) => (
                    <li key={dossier.id}>
                      <Link
                        href={`/dossiers/${encodeURIComponent(dossier.id)}`}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 transition-colors hover:text-[#DFFF00]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="rounded border border-[#2A2D34] bg-[#15171B] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                            {dossier.status}
                          </span>
                          <span className="truncate text-xs font-medium text-zinc-100">
                            {dossier.research_question}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {formatDate(dossier.updated_at)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {summary.counts.proteins === 0 && (
            <EmptyState
              badge="Empty Registry"
              title="No persisted records yet"
              description="Search for a UniProt accession in Explore and ingest it to populate the registry, dossiers, evidence, and structures."
            />
          )}
        </>
      )}
    </div>
  );
}