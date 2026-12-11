"use client";

import { Activity, AlertTriangle, CheckCircle2, RefreshCw, XCircle } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { useBackendHealth } from "@/features/system/hooks/useBackendHealth";
import { env } from "@/lib/env";

export default function SettingsPage() {
  const { state, snapshot, isChecking, checkNow } = useBackendHealth({
    pollIntervalMs: 30_000,
  });

  const statusMeta = {
    checking: {
      label: "Checking Backend Connectivity…",
      badgeClass: "border-zinc-600 bg-zinc-800/60 text-zinc-300",
      Icon: Activity,
    },
    online_ready: {
      label: "Backend Online & Ready",
      badgeClass: "border-emerald-500/45 bg-emerald-950/40 text-emerald-300",
      Icon: CheckCircle2,
    },
    online_not_ready: {
      label: "Backend Online — Not Ready (Degraded)",
      badgeClass: "border-amber-500/45 bg-amber-950/40 text-amber-300",
      Icon: AlertTriangle,
    },
    unavailable: {
      label: "Backend Unavailable",
      badgeClass: "border-rose-500/45 bg-rose-950/40 text-rose-300",
      Icon: XCircle,
    },
  }[state];

  const StatusIcon = statusMeta.Icon;

  return (
    <div className="space-y-6 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E2127] pb-5">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
            GET /health • GET /ready
          </span>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Platform Settings & Backend Health
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Real-time liveness and readiness monitoring against the configured ProtSynth FastAPI service (auto-polls every 30s).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void checkNow()}
          disabled={isChecking}
          className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 py-2 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? "animate-spin" : ""}`} />
          <span>{isChecking ? "Probing…" : "Check Now"}</span>
        </button>
      </header>

      {/* Primary Backend Status Banner */}
      <section
        aria-label="Backend Connectivity Status"
        className="ps-panel rounded p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`flex h-10 w-10 items-center justify-center rounded border ${statusMeta.badgeClass}`}
            >
              <StatusIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-white">
                {statusMeta.label}
              </h2>
              <p className="font-mono text-xs text-zinc-400">
                Active Base URL: <span className="text-[#DFFF00]">{env.apiBaseUrl}</span>
              </p>
            </div>
          </div>

          <span
            className={`rounded border px-2.5 py-1 font-mono text-xs font-semibold uppercase ${statusMeta.badgeClass}`}
          >
            {state.replace(/_/g, " ")}
          </span>
        </div>

        {/* Connection / Degraded Error Details */}
        {snapshot?.error && (
          <div
            role="alert"
            className="mt-4 rounded border border-rose-500/35 bg-rose-950/25 px-4 py-3 text-xs text-rose-200"
          >
            <p className="font-mono font-semibold uppercase text-rose-300">
              {snapshot.error.code}
            </p>
            <p className="mt-1">{snapshot.error.message}</p>
          </div>
        )}

        {/* Probe Breakdown: Liveness vs Readiness */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {/* Liveness (/health) */}
          <div className="rounded border border-[#22252C] bg-[#0B0B0B] p-4">
            <div className="flex items-center justify-between border-b border-[#1A1D23] pb-2">
              <span className="font-mono text-xs font-semibold text-white">
                Liveness Probe (GET /health)
              </span>
              <span
                className={`font-mono text-xs font-semibold uppercase ${
                  snapshot?.health?.status === "ok"
                    ? "text-emerald-400"
                    : "text-rose-400"
                }`}
              >
                {snapshot?.health?.status ?? "unreachable"}
              </span>
            </div>

            <dl className="mt-3 space-y-2 font-mono text-xs">
              <div className="flex justify-between">
                <dt className="text-zinc-500">Service</dt>
                <dd className="text-zinc-200">{snapshot?.health?.service ?? "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Version</dt>
                <dd className="text-zinc-200">{snapshot?.health?.version ?? "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Backend Env</dt>
                <dd className="text-zinc-200">
                  {snapshot?.health?.environment ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Last Successful Health Check</dt>
                <dd className="text-[#DFFF00]">
                  {snapshot?.lastHealthyAt ?? "Never"}
                </dd>
              </div>
            </dl>
          </div>

          {/* Readiness (/ready) */}
          <div className="rounded border border-[#22252C] bg-[#0B0B0B] p-4">
            <div className="flex items-center justify-between border-b border-[#1A1D23] pb-2">
              <span className="font-mono text-xs font-semibold text-white">
                Readiness Probe (GET /ready)
              </span>
              <span
                className={`font-mono text-xs font-semibold uppercase ${
                  snapshot?.readiness?.status === "ready"
                    ? "text-emerald-400"
                    : snapshot?.readiness?.status
                      ? "text-amber-400"
                      : "text-rose-400"
                }`}
              >
                {snapshot?.readiness?.status ?? "unavailable"}
              </span>
            </div>

            <dl className="mt-3 space-y-2 font-mono text-xs">
              <div className="flex justify-between">
                <dt className="text-zinc-500">Database Connectivity</dt>
                <dd
                  className={
                    snapshot?.readiness?.database === "connected"
                      ? "text-emerald-400"
                      : "text-amber-300"
                  }
                >
                  {snapshot?.readiness?.database ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Active AI Provider</dt>
                <dd className="text-[#00E5FF]">
                  {snapshot?.readiness?.ai_provider ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">HTTP Status</dt>
                <dd className="text-zinc-200">
                  {snapshot?.readinessHttpStatus ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Last Probe Attempt</dt>
                <dd className="text-zinc-300">{snapshot?.lastCheckedAt ?? "—"}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Environment Configuration Summary */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card
          title="Environment Configuration"
          subtitle="Configurable local and production API origins"
        >
          <dl className="space-y-2.5 font-mono text-xs">
            <div className="flex justify-between border-b border-[#1D2026] pb-2">
              <dt className="text-zinc-500">Resolved API Base URL</dt>
              <dd className="text-[#DFFF00]">{env.apiBaseUrl}</dd>
            </div>
            <div className="flex justify-between border-b border-[#1D2026] pb-2">
              <dt className="text-zinc-500">NEXT_PUBLIC_API_BASE_URL (Local)</dt>
              <dd className="text-zinc-200">{env.localApiBaseUrl}</dd>
            </div>
            <div className="flex justify-between border-b border-[#1D2026] pb-2">
              <dt className="text-zinc-500">NEXT_PUBLIC_PRODUCTION_API_BASE_URL</dt>
              <dd className="text-zinc-200">{env.productionApiBaseUrl}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">NEXT_PUBLIC_APP_ENV</dt>
              <dd className="text-[#00E5FF]">{env.appEnv}</dd>
            </div>
          </dl>
        </Card>

        <Card
          title="3D Molecular Viewer Defaults"
          subtitle="Isolated Mol* boundary configuration"
        >
          <dl className="space-y-2.5 font-mono text-xs">
            <div className="flex justify-between border-b border-[#1D2026] pb-2">
              <dt className="text-zinc-500">Default Chain Palette</dt>
              <dd className="text-zinc-200">ProtSynth Neon (10 Chains)</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Spatial Background</dt>
              <dd className="text-zinc-200">Chrome Black (#050505)</dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
