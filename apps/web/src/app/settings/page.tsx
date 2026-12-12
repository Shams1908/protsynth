"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { env } from "@/lib/env";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { HealthResponse, ReadinessResponse } from "@/types/api";

type Tone = "ok" | "warn" | "error" | "idle";

function StateBadge({ tone, label }: { tone: Tone; label: string }) {
  const classes =
    tone === "ok"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : tone === "warn"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
        : tone === "error"
          ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
          : "border-[#2A2D34] bg-[#15171B] text-zinc-400";
  return (
    <span className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${classes}`}>
      {label}
    </span>
  );
}

/**
 * Settings & System Health (`/settings`).
 *
 * Reflects the live backend liveness (`/health`) and readiness (`/ready`)
 * probes. No status is hardcoded, and no secrets or infrastructure details are
 * requested or displayed.
 */
export default function SettingsPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [readinessDegraded, setReadinessDegraded] = useState(false);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(true);

  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setHealthLoading(true);
    setReadinessLoading(true);
    setHealth(null);
    setReadiness(null);
    setHealthError(null);
    setReadinessError(null);
    setReadinessDegraded(false);

    apiClient
      .getHealth()
      .then((data) => {
        if (cancelled) return;
        setHealth(data);
        setLastCheckedAt(new Date().toLocaleTimeString());
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setHealthError(
          err instanceof ApiClientError
            ? err.message
            : "API unreachable. Check that the backend is running and NEXT_PUBLIC_API_BASE_URL is correct."
        );
      })
      .finally(() => {
        if (!cancelled) setHealthLoading(false);
      });

    apiClient
      .getReadiness()
      .then((data) => {
        if (!cancelled) setReadiness(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 503) {
          // Readiness reports a failure via HTTP 503; the dependency is unavailable.
          setReadinessDegraded(true);
        } else {
          setReadinessError(
            err instanceof ApiClientError ? err.message : "Readiness probe failed."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setReadinessLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);

  const connectionTone: Tone = healthLoading ? "idle" : health ? "ok" : "error";
  const connectionLabel = healthLoading ? "Checking…" : health ? "Connected" : "Unreachable";

  const readinessTone: Tone = readinessLoading
    ? "idle"
    : readiness
      ? "ok"
      : readinessDegraded
        ? "warn"
        : "error";
  const readinessLabel = readinessLoading
    ? "Checking…"
    : readiness
      ? "Ready"
      : readinessDegraded
        ? "Degraded"
        : "Unreachable";

  return (
    <div className="space-y-6 pb-12">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E2127] pb-5">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
            Settings • System Health
          </span>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">
            Platform Settings &amp; System Health
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-zinc-400">
            Live backend liveness and readiness. Configuration is environment-driven and read-only in
            the interface.
          </p>
        </div>
        <button
          type="button"
          onClick={retry}
          className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Re-check
        </button>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="API Connection" subtitle="Frontend → backend connectivity">
          <div className="flex items-center justify-between border-b border-[#1D2026] pb-2.5">
            <span className="font-mono text-xs text-zinc-500">State</span>
            <StateBadge tone={connectionTone} label={connectionLabel} />
          </div>
          <dl className="mt-2.5 space-y-2 font-mono text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-zinc-500">NEXT_PUBLIC_API_BASE_URL</dt>
              <dd className="break-all text-[#DFFF00]">{env.apiBaseUrl}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-zinc-500">NEXT_PUBLIC_APP_ENV</dt>
              <dd className="text-[#00E5FF]">{env.appEnv}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-zinc-500">Last successful health check</dt>
              <dd className="text-zinc-200">{lastCheckedAt ?? "—"}</dd>
            </div>
          </dl>
          {healthError && (
            <div className="mt-3">
              <ErrorState title="API unavailable" message={healthError} />
            </div>
          )}
        </Card>

        <Card title="Backend Health" subtitle="GET /health (liveness)">
          {healthLoading ? (
            <LoadingSkeleton rows={2} />
          ) : health ? (
            <dl className="divide-y divide-[#1B1E24] text-xs">
              <div className="flex justify-between py-2">
                <dt className="text-zinc-500">Status</dt>
                <dd className="font-mono text-emerald-300">{health.status}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-500">Service</dt>
                <dd className="font-mono text-zinc-200">{health.service}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-500">Version</dt>
                <dd className="font-mono text-zinc-200">{health.version}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-500">Environment</dt>
                <dd className="font-mono text-zinc-200">{health.environment}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-xs text-zinc-500">No health response available.</p>
          )}
        </Card>

        <Card title="Backend Readiness" subtitle="GET /ready (dependency probe)">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              Readiness state
            </span>
            <StateBadge tone={readinessTone} label={readinessLabel} />
          </div>
          {readinessLoading ? (
            <LoadingSkeleton rows={2} />
          ) : readiness ? (
            <dl className="divide-y divide-[#1B1E24] text-xs">
              <div className="flex justify-between py-2">
                <dt className="text-zinc-500">Status</dt>
                <dd className="font-mono text-emerald-300">{readiness.status}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-500">Database</dt>
                <dd className="font-mono text-zinc-200">{readiness.database}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-500">AI provider mode</dt>
                <dd className="font-mono text-zinc-200">{readiness.ai_provider}</dd>
              </div>
            </dl>
          ) : readinessDegraded ? (
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-400">
                Readiness probe returned HTTP 503 — a required dependency is unavailable.
              </span>
              <StateBadge tone="warn" label="Degraded" />
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              {readinessError ?? "No readiness response available."}
            </p>
          )}
        </Card>

        <Card title="Workspace Defaults" subtitle="Informational — not user-configurable">
          <dl className="space-y-2.5 font-mono text-xs">
            <div className="flex justify-between border-b border-[#1D2026] pb-2">
              <dt className="text-zinc-500">Default chain palette</dt>
              <dd className="text-zinc-200">ProtSynth Neon (6+ chains)</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Spatial background</dt>
              <dd className="text-zinc-200">Chrome Black (#050505)</dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
            These values are fixed by the workstation design; no configuration control is exposed.
          </p>
        </Card>
      </div>
    </div>
  );
}