"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { AnalyticsOverview } from "@/types/api";

interface Bucket {
  label: string;
  count: number;
}

function DistributionList({
  items,
  emptyMessage,
}: {
  items: Bucket[];
  emptyMessage: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-zinc-500">{emptyMessage}</p>;
  }

  const max = Math.max(...items.map((item) => item.count), 1);

  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.label} className="space-y-1">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
            <span className="truncate text-zinc-200">{item.label}</span>
            <span className="text-[#DFFF00]">{item.count}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded bg-[#181A1F]">
            <div
              className="h-full rounded bg-[#DFFF00]"
              style={{ width: `${Math.max(4, Math.round((item.count / max) * 100))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Analytics (`/analytics`).
 *
 * Renders database-derived distributions from `GET /api/v1/analytics/overview`.
 * Missing values are preserved as explicit "Not provided" categories; empty
 * datasets show honest empty states; no time-series or illustrative numbers are
 * fabricated.
 */
export default function AnalyticsPage() {
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    apiClient
      .getAnalyticsOverview()
      .then((data) => {
        if (!cancelled) setOverview(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setOverview(null);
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

  const totalRecords = overview
    ? overview.proteins.total +
      overview.dossiers.total +
      overview.evidence.total +
      overview.structures.total
    : 0;

  return (
    <div className="space-y-6 pb-16">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Analytics • Database-Derived
        </span>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
          Structural Intelligence Analytics
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Distributions computed from persisted ProtSynth records. Categories reflect stored values
          only; no inferred insights or illustrative data.
        </p>
      </header>

      {error && (
        <div className="space-y-3">
          <ErrorState title="Unable to load analytics" message={error} />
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

      {!error && !loading && overview && (
        <>
          {totalRecords === 0 && (
            <div className="rounded border border-dashed border-[#2B2E35] bg-[#101010]/80 px-6 py-8 text-center">
              <p className="text-sm font-semibold text-zinc-200">No persisted data to analyze yet</p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
                Analytics are computed from persisted records. Ingest a protein from Explore to
                populate the registry and evidence.
              </p>
              <Link
                href="/explore"
                className="mt-4 inline-block rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
              >
                Go to Explore
              </Link>
            </div>
          )}

          {/* 1. Protein landscape */}
          <section aria-label="Protein landscape" className="space-y-3">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Protein Landscape
              <span className="ml-2 font-mono text-[11px] font-normal text-zinc-500">
                {overview.proteins.total} total
              </span>
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="By Organism" subtitle="Distinct persisted organism values">
                <DistributionList
                  items={overview.proteins.by_organism.map((bucket) => ({
                    label: bucket.organism ?? "Not provided",
                    count: bucket.count,
                  }))}
                  emptyMessage="No persisted proteins with organism data."
                />
              </Card>
              <Card title="By Source" subtitle="Ingestion source of persisted proteins">
                <DistributionList
                  items={overview.proteins.by_source.map((bucket) => ({
                    label: bucket.source,
                    count: bucket.count,
                  }))}
                  emptyMessage="No persisted proteins."
                />
              </Card>
            </div>
          </section>

          {/* 2 + 3. Dossier + Evidence distributions */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card
              title="Dossier Status Distribution"
              subtitle={`${overview.dossiers.total} persisted dossier(s)`}
            >
              <DistributionList
                items={overview.dossiers.by_status.map((bucket) => ({
                  label: bucket.status,
                  count: bucket.count,
                }))}
                emptyMessage="No persisted dossiers."
              />
            </Card>
            <Card
              title="Evidence Verification Distribution"
              subtitle={`${overview.evidence.total} persisted evidence record(s)`}
            >
              <DistributionList
                items={overview.evidence.by_verification_status.map((bucket) => ({
                  label: bucket.verification_status,
                  count: bucket.count,
                }))}
                emptyMessage="No persisted evidence records."
              />
            </Card>
          </div>

          {/* 4. Structure landscape */}
          <section aria-label="Structure landscape" className="space-y-3">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Structure Landscape
              <span className="ml-2 font-mono text-[11px] font-normal text-zinc-500">
                {overview.structures.total} total
              </span>
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="By Type" subtitle="Experimental vs. predicted classification">
                <DistributionList
                  items={overview.structures.by_type.map((bucket) => ({
                    label: bucket.structure_type,
                    count: bucket.count,
                  }))}
                  emptyMessage="No persisted structures."
                />
              </Card>
              <Card title="By Source" subtitle="Source of persisted structures">
                <DistributionList
                  items={overview.structures.by_source.map((bucket) => ({
                    label: bucket.source,
                    count: bucket.count,
                  }))}
                  emptyMessage="No persisted structures."
                />
              </Card>
            </div>
          </section>

          {/* 5. Activity trends (not supported) */}
          <section aria-label="Activity trends">
            <Card title="Activity Trends" subtitle="Time-series analytics" badge="Not available">
              <p className="text-xs leading-relaxed text-zinc-400">
                Time-series trends are intentionally not shown. Evidence and structure records have no
                timestamps, and portable date bucketing/timezone semantics differ between SQLite and
                PostgreSQL, so the backend does not expose a trend metric. Rather than fabricate a
                series, this panel stays empty until a supported aggregation and the required
                timestamps exist.
              </p>
            </Card>
          </section>
        </>
      )}
    </div>
  );
}