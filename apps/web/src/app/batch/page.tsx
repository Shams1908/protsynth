"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Layers, RefreshCw, XCircle } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { BatchItemStatus, BatchJob, BatchJobDetail, BatchJobStatus } from "@/types/api";

const POLL_INTERVAL_MS = 3000;
const MAX_ITEMS = 50;

const JOB_STYLES: Record<BatchJobStatus, string> = {
  queued: "border-[#2A2D34] bg-[#15171B] text-zinc-400",
  running: "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]",
  completed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  completed_with_errors: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  failed: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  cancelled: "border-[#2A2D34] bg-[#15171B] text-zinc-400",
};

const ITEM_STYLES: Record<BatchItemStatus, string> = {
  pending: "border-[#2A2D34] bg-[#15171B] text-zinc-400",
  running: "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]",
  completed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  failed: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  skipped: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  cancelled: "border-[#2A2D34] bg-[#15171B] text-zinc-400",
};

const TERMINAL_STATUSES: BatchJobStatus[] = [
  "completed",
  "completed_with_errors",
  "failed",
  "cancelled",
];

function isTerminal(status: BatchJobStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export default function BatchPage() {
  const [rawAccessions, setRawAccessions] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const [jobs, setJobs] = useState<BatchJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [jobsReloadToken, setJobsReloadToken] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BatchJobDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const parsed = useMemo(() => {
    const values = rawAccessions
      .split(/[\n,]/)
      .map((value) => value.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    const duplicates: string[] = [];
    const unique: string[] = [];
    for (const value of values) {
      const key = value.toLowerCase();
      if (seen.has(key)) {
        duplicates.push(value);
        continue;
      }
      seen.add(key);
      unique.push(value);
    }
    return { values, unique, duplicates };
  }, [rawAccessions]);

  const refreshJobs = useCallback(() => setJobsReloadToken((token) => token + 1), []);

  useEffect(() => {
    let cancelled = false;
    setJobsLoading(true);
    setJobsError(null);
    apiClient
      .listBatches(20, 0)
      .then((response) => {
        if (cancelled) return;
        setJobs(response.items);
        setSelectedId((current) => current ?? response.items[0]?.id ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setJobs([]);
        setJobsError(
          err instanceof ApiClientError ? err.message : "Unable to load batch history."
        );
      })
      .finally(() => {
        if (!cancelled) setJobsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jobsReloadToken]);

  const loadDetail = useCallback(async (batchId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      setDetail(await apiClient.getBatch(batchId));
    } catch (err) {
      setDetail(null);
      setDetailError(
        err instanceof ApiClientError ? err.message : "Unable to load the batch job."
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  // Gentle polling only while the selected job is non-terminal.
  useEffect(() => {
    if (!selectedId || !detail || isTerminal(detail.status)) return;
    if (pollTimer.current) clearInterval(pollTimer.current);
    pollTimer.current = setInterval(() => {
      void loadDetail(selectedId);
    }, POLL_INTERVAL_MS);
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
      pollTimer.current = null;
    };
  }, [selectedId, detail, loadDetail]);

  const submitBatch = async () => {
    setSubmitError(null);
    setSubmitSuccess(null);
    if (parsed.values.length === 0) {
      setSubmitError("Enter at least one protein accession.");
      return;
    }
    if (parsed.values.length > MAX_ITEMS) {
      setSubmitError(`A batch may contain at most ${MAX_ITEMS} items.`);
      return;
    }
    setSubmitting(true);
    try {
      const job = await apiClient.createBatch({
        job_type: "protein_ingestion",
        items: parsed.unique.map((accession) => ({ accession })),
        idempotency_key: idempotencyKey.trim() || null,
      });
      setRawAccessions("");
      setIdempotencyKey("");
      setSubmitSuccess(
        `Batch submitted: ${job.total_items} item(s). Progress is tracked from persisted job state.`
      );
      refreshJobs();
      setSelectedId(job.id);
      await loadDetail(job.id);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const invalid = err.details?.invalid_items;
        setSubmitError(
          Array.isArray(invalid) && invalid.length > 0
            ? `${err.message} Check: ${invalid
                .map((entry) => (entry as { accession?: string }).accession ?? "item")
                .join(", ")}`
            : err.message
        );
      } else {
        setSubmitError("Unable to submit the batch.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (action: "retry" | "cancel") => {
    if (!detail) return;
    setActing(true);
    setActionError(null);
    try {
      if (action === "retry") await apiClient.retryBatch(detail.id);
      else await apiClient.cancelBatch(detail.id);
      await loadDetail(detail.id);
      refreshJobs();
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : `Unable to ${action} the batch job.`
      );
    } finally {
      setActing(false);
    }
  };

  const retryableFailed = detail?.items.some((item) => item.status === "failed" && item.retryable);
  const canCancel = detail && (detail.status === "queued" || detail.status === "running");
  const canRetry = detail && retryableFailed && detail.status !== "running";

  return (
    <div className="space-y-6 pb-12">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Observable Jobs • Item-Level Isolation
        </span>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">
          Batch Protein Research
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Submit multiple accessions to the existing deterministic ingestion workflow. Each item is
          processed independently; partial success and failure are reported from persisted job state.
          Progress is never simulated.
        </p>
      </header>

      <section className="rounded border border-[#24262B] bg-[#101010]/90 p-4" aria-label="Submit a batch">
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Accessions (one per line, max {MAX_ITEMS})
          </span>
          <textarea
            aria-label="Batch accessions"
            value={rawAccessions}
            onChange={(event) => setRawAccessions(event.target.value)}
            rows={5}
            className="rounded border border-[#282B31] bg-[#0B0B0B] px-3 py-2 font-mono text-sm text-zinc-100"
            placeholder={"P69905\nP01308\nP02144"}
          />
        </label>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex flex-1 flex-col gap-1 text-xs text-zinc-400">
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              Idempotency key (optional)
            </span>
            <input
              aria-label="Idempotency key"
              value={idempotencyKey}
              onChange={(event) => setIdempotencyKey(event.target.value)}
              className="h-10 rounded border border-[#282B31] bg-[#0B0B0B] px-3 font-mono text-sm text-zinc-100"
              placeholder="e.g. kinase-panel-2026-12"
            />
          </label>
          <button
            type="button"
            onClick={submitBatch}
            disabled={submitting || parsed.values.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-40"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            {submitting ? "Submitting…" : "Submit batch"}
          </button>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-zinc-500">
          <span>{parsed.values.length} item(s)</span>
          {parsed.duplicates.length > 0 && (
            <span className="text-amber-300">
              {parsed.duplicates.length} duplicate(s) will be skipped
            </span>
          )}
          {parsed.values.length > MAX_ITEMS && (
            <span className="text-rose-300">Over the {MAX_ITEMS}-item limit</span>
          )}
        </div>

        {submitError && (
          <div className="mt-3">
            <ErrorState title="Batch not submitted" message={submitError} />
          </div>
        )}
        {submitSuccess && (
          <p role="status" className="mt-3 rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {submitSuccess}
          </p>
        )}
      </section>

      {jobsError && (
        <div className="space-y-3">
          <ErrorState title="Unable to load batch history" message={jobsError} />
          <button
            type="button"
            onClick={refreshJobs}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {!jobsError && jobsLoading && jobs.length === 0 && <LoadingSkeleton rows={3} />}

      {!jobsError && !jobsLoading && jobs.length === 0 && (
        <EmptyState
          badge="No Batch Jobs"
          title="No batch jobs have been submitted"
          description="Submit a batch above. Jobs and item outcomes are persisted and shown here once created."
        />
      )}

      {!jobsError && jobs.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_1fr]">
          <section aria-label="Batch history" className="space-y-2">
            <h2 className="text-sm font-semibold text-white">Batch history</h2>
            <ul className="space-y-2">
              {jobs.map((job) => {
                const active = job.id === selectedId;
                return (
                  <li key={job.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(job.id)}
                      aria-pressed={active}
                      className={`w-full rounded border px-3 py-2 text-left ${
                        active
                          ? "border-[#DFFF00]/55 bg-[#DFFF00]/10"
                          : "border-[#24262B] bg-[#101010] hover:border-[#2C3038]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${JOB_STYLES[job.status]}`}
                        >
                          {job.status}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-600">
                          {Math.round(job.progress * 100)}%
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-zinc-500">
                        {job.completed_items}/{job.total_items} completed •{" "}
                        {new Date(job.created_at).toLocaleString()}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label="Batch detail" className="space-y-3">
            {detailError && <ErrorState title="Unable to load batch" message={detailError} />}
            {detailLoading && !detail && <LoadingSkeleton rows={4} />}

            {detail && (
              <>
                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${JOB_STYLES[detail.status]}`}
                      >
                        {detail.status}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {detail.job_type}
                      </span>
                      {detail.cancel_requested && (
                        <span className="font-mono text-[10px] text-amber-300">
                          cancellation requested
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      {canRetry && (
                        <button
                          type="button"
                          onClick={() => runAction("retry")}
                          disabled={acting}
                          className="inline-flex items-center gap-1 rounded border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-2.5 py-1 font-mono text-[11px] text-[#00E5FF] disabled:opacity-40"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" /> Retry failed
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => runAction("cancel")}
                          disabled={acting}
                          className="inline-flex items-center gap-1 rounded border border-rose-500/50 bg-rose-500/10 px-2.5 py-1 font-mono text-[11px] text-rose-200 disabled:opacity-40"
                        >
                          <XCircle className="h-3 w-3" aria-hidden="true" /> Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  {actionError && (
                    <div className="mt-3">
                      <ErrorState title="Action failed" message={actionError} />
                    </div>
                  )}
                  {detail.error_message && (
                    <p className="mt-2 rounded border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
                      {detail.error_message}
                    </p>
                  )}

                  <div className="mt-3">
                    <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                      <span>
                        {detail.completed_items + detail.failed_items + detail.skipped_items} of{" "}
                        {detail.total_items} processed
                      </span>
                      <span>{Math.round(detail.progress * 100)}%</span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={Math.round(detail.progress * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Batch progress"
                      className="mt-1 h-2 w-full overflow-hidden rounded bg-[#1A1C20]"
                    >
                      <div
                        className="h-full bg-[#DFFF00]"
                        style={{ width: `${Math.round(detail.progress * 100)}%` }}
                      />
                    </div>
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 font-mono text-[10px] text-zinc-500">
                    <div>
                      <dt className="uppercase tracking-wider text-zinc-600">Completed</dt>
                      <dd className="text-emerald-300">{detail.completed_items}</dd>
                    </div>
                    <div>
                      <dt className="uppercase tracking-wider text-zinc-600">Failed</dt>
                      <dd className="text-rose-300">{detail.failed_items}</dd>
                    </div>
                    <div>
                      <dt className="uppercase tracking-wider text-zinc-600">Skipped</dt>
                      <dd className="text-amber-300">{detail.skipped_items}</dd>
                    </div>
                  </dl>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#1A1C20] pt-2 font-mono text-[10px] text-zinc-600">
                    <span>Created {new Date(detail.created_at).toLocaleString()}</span>
                    {detail.started_at && (
                      <span>Started {new Date(detail.started_at).toLocaleString()}</span>
                    )}
                    {detail.completed_at && (
                      <span>Completed {new Date(detail.completed_at).toLocaleString()}</span>
                    )}
                  </div>
                </div>

                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <h3 className="text-sm font-semibold text-white">Items</h3>
                  <ul className="mt-2 space-y-2">
                    {detail.items.map((item) => (
                      <li
                        key={item.id}
                        className="rounded border border-[#1F2227] bg-[#0B0B0B] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-zinc-200">
                            {item.item_key}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${ITEM_STYLES[item.status]}`}
                          >
                            {item.status}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-600">
                            attempts: {item.attempts}
                          </span>
                          {item.status === "failed" && (
                            <span className="font-mono text-[10px] text-zinc-600">
                              {item.retryable ? "retryable" : "not retryable"}
                            </span>
                          )}
                        </div>
                        {item.status === "completed" && item.result_payload && (
                          <p className="mt-1 font-mono text-[10px] text-zinc-500">
                            {String(item.result_payload.ingestion_status ?? "ingested")} • protein{" "}
                            {String(item.result_payload.protein_id ?? "—").slice(0, 8)}…
                          </p>
                        )}
                        {item.status === "failed" && item.error_message && (
                          <p className="mt-1 text-[11px] text-rose-300">
                            {item.error_code ? `${item.error_code}: ` : ""}
                            {item.error_message}
                          </p>
                        )}
                        {item.status === "skipped" && item.error_message && (
                          <p className="mt-1 text-[11px] text-amber-300">{item.error_message}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      <p className="text-[11px] text-zinc-600">
        Need a single target instead? Use{" "}
        <Link href="/explore" className="text-[#00E5FF] hover:underline">
          Explore
        </Link>{" "}
        to ingest one protein interactively.
      </p>
    </div>
  );
}