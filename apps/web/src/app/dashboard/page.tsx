"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { useDashboardSummary } from "@/features/dashboard/hooks/useDashboardSummary";
import { useProteins } from "@/features/proteins/hooks/useProteins";
import { useBackendHealth } from "@/features/system/hooks/useBackendHealth";

interface ModuleStatusRow {
  id: string;
  module: string;
  route: string;
  status: string;
  notes: string;
}

const MODULE_ROWS: ModuleStatusRow[] = [
  {
    id: "home",
    module: "ProtSynth 3D Workstation & MVP Dashboard",
    route: "/",
    status: "API Connected",
    notes: "Consumes GET /api/v1/proteins and POST /api/v1/proteins/search",
  },
  {
    id: "explore",
    module: "Explore, Search & Accession Ingestion",
    route: "/explore",
    status: "API Connected",
    notes: "Internal DB matches separated from external candidates + POST /api/v1/proteins/ingest",
  },
  {
    id: "dossiers",
    module: "Research Dossiers",
    route: "/dossiers",
    status: "API Connected",
    notes: "Consumes GET /api/v1/dossiers and GET /api/v1/dossiers/{id}",
  },
  {
    id: "structures",
    module: "3D Structure & Construct Laboratory",
    route: "/structures",
    status: "API Connected",
    notes: "Consumes GET /api/v1/structures/{id} and GET /api/v1/constructs/{id} + Mol*",
  },
  {
    id: "evidence",
    module: "Experimental Evidence Explorer",
    route: "/evidence",
    status: "API Connected",
    notes: "Consumes GET /api/v1/evidence/{id} with confidence & verification_status separation",
  },
  {
    id: "settings",
    module: "System Health & Readiness Monitor",
    route: "/settings",
    status: "API Connected",
    notes: "Consumes GET /health and GET /ready independently",
  },
  {
    id: "chat",
    module: "AI Protein Research Chat",
    route: "/chat",
    status: "Mock Preview",
    notes: "Explicitly labeled mock conversation mode until AI chat endpoint is added",
  },
];

const columns: Column<ModuleStatusRow>[] = [
  {
    key: "module",
    header: "Module",
    render: (row) => (
      <Link href={row.route} className="font-medium text-zinc-100 hover:text-[#DFFF00]">
        {row.module}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-2.5 py-0.5 font-mono text-xs font-medium text-[#DFFF00]">
        {row.status}
      </span>
    ),
  },
  {
    key: "notes",
    header: "Architecture Notes",
    render: (row) => <span className="text-zinc-400">{row.notes}</span>,
  },
];

export default function DashboardPage() {
  const {
    summary,
    isLoading: isSummaryLoading,
    error: summaryError,
    refresh: refreshSummary,
  } = useDashboardSummary();
  const { total, isLoading: isProteinsLoading, error: proteinsError } = useProteins({
    limit: 1,
    offset: 0,
  });
  const { state, snapshot } = useBackendHealth({ pollIntervalMs: 30_000 });

  const countsPending = isSummaryLoading && !summary;

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Backend & Platform Module Status
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Live operational telemetry and integration status across ProtSynth product boundaries.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Persisted Records" subtitle="GET /api/v1/dashboard/summary">
          {summaryError ? (
            <div className="space-y-2" role="alert">
              <p className="font-mono text-2xl font-semibold text-white">Unavailable</p>
              <p className="text-xs text-zinc-400">{summaryError.code}</p>
              <button
                type="button"
                onClick={() => void refreshSummary()}
                className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1 font-mono text-[11px] text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : countsPending ? (
            <p className="font-mono text-2xl font-semibold text-white">…</p>
          ) : (
            <dl className="grid grid-cols-2 gap-2 font-mono">
              {(
                [
                  ["Proteins", summary?.counts.proteins ?? 0],
                  ["Dossiers", summary?.counts.dossiers ?? 0],
                  ["Evidence", summary?.counts.evidence ?? 0],
                  ["Structures", summary?.counts.structures ?? 0],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded border border-[#1E2127] bg-[#0B0B0B] p-2">
                  <dt className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</dt>
                  <dd className="mt-0.5 text-lg font-semibold text-white">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-2 text-xs text-zinc-400">
            {proteinsError
              ? proteinsError.code
              : countsPending
                ? "Loading database counts"
                : `${isProteinsLoading ? "…" : total} proteins indexed`}
          </p>
        </Card>

        <Card title="Backend Liveness" subtitle="GET /health">
          <p className="font-mono text-2xl font-semibold uppercase text-white">
            {snapshot?.health?.status ?? "Offline"}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {snapshot?.health
              ? `${snapshot.health.service} v${snapshot.health.version}`
              : "Service unreachable"}
          </p>
        </Card>

        <Card title="Database & AI Readiness" subtitle="GET /ready">
          <p className="font-mono text-2xl font-semibold uppercase text-white">
            {state === "online_ready"
              ? "Ready"
              : state === "online_not_ready"
                ? "Degraded"
                : state === "checking"
                  ? "…"
                  : "Unavailable"}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            DB: {snapshot?.readiness?.database ?? "—"} • AI:{" "}
            {snapshot?.readiness?.ai_provider ?? "—"}
          </p>
        </Card>
      </div>

      <Card
        title="Platform Modules"
        subtitle="Integration status across ProtSynth frontend boundaries"
      >
        <DataTable columns={columns} rows={MODULE_ROWS} rowKey={(row) => row.id} />
      </Card>
    </div>
  );
}
