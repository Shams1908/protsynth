"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, MessageSquarePlus, RefreshCw, X } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useClientQueryParam } from "@/lib/use-client-query-param";
import { ApiClientError, apiClient } from "@/services/api-client";
import type {
  Protein,
  ReviewDetail,
  ReviewHistoryEntry,
  ReviewItem,
  ReviewStatus,
  SupportStatus,
} from "@/types/api";

const PAGE_SIZE = 10;

const STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: "PENDING REVIEW",
  approved: "APPROVED",
  rejected: "REJECTED",
  revised: "NEEDS REVISION",
};

const STATUS_STYLES: Record<ReviewStatus, string> = {
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  approved: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  rejected: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  revised: "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]",
};

const SUPPORT_STYLES: Record<SupportStatus, string> = {
  unassessed: "border-[#2A2D34] bg-[#15171B] text-zinc-400",
  supported: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  contradicted: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  insufficient: "border-amber-500/40 bg-amber-500/10 text-amber-200",
};

function StatusBadge({ status }: { status: ReviewStatus }) {
  return (
    <span
      className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

function HistoryRow({ entry }: { entry: ReviewHistoryEntry }) {
  const isAnnotation = entry.record_type === "annotation";
  return (
    <li className="rounded border border-[#24262B] bg-[#0B0B0B] px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${
            isAnnotation
              ? "border-[#2A2D34] bg-[#15171B] text-zinc-400"
              : STATUS_STYLES[entry.review_status]
          }`}
        >
          {isAnnotation ? "ANNOTATION" : entry.review_status}
        </span>
        <span className="font-mono text-[10px] text-zinc-500">{entry.reviewer}</span>
        {!isAnnotation && entry.previous_status && (
          <span className="font-mono text-[10px] text-zinc-600">
            {entry.previous_status} → {entry.review_status}
          </span>
        )}
        <span className="ml-auto font-mono text-[10px] text-zinc-600">
          {new Date(entry.reviewed_at).toLocaleString()}
        </span>
      </div>
      {entry.review_notes && (
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">{entry.review_notes}</p>
      )}
    </li>
  );
}

export default function ReviewPage() {
  const initialFindingId = useClientQueryParam("finding");
  const [proteins, setProteins] = useState<Protein[]>([]);
  const [proteinFilter, setProteinFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<ReviewStatus>("pending");

  const [items, setItems] = useState<ReviewItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [reviewer, setReviewer] = useState("");
  const [notes, setNotes] = useState("");
  const [revisedStatement, setRevisedStatement] = useState("");
  const [pendingDecision, setPendingDecision] = useState<
    "approved" | "rejected" | "revised" | null
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [annotationNotes, setAnnotationNotes] = useState("");

  useEffect(() => {
    apiClient
      .listProteins(100, 0)
      .then((response) => setProteins(response.items))
      .catch(() => setProteins([]));
  }, []);

  // Deep-link a specific finding from an AI citation/finding link.
  useEffect(() => {
    if (initialFindingId) setSelectedId(initialFindingId);
  }, [initialFindingId]);

  const refreshList = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiClient
      .listReviews({
        review_status: statusFilter,
        protein_id: proteinFilter || null,
        limit: PAGE_SIZE,
        offset,
      })
      .then((response) => {
        if (cancelled) return;
        setItems(response.items);
        setTotal(response.total);
        setSelectedId((current) => current ?? response.items[0]?.finding_id ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
        setError(
          err instanceof ApiClientError ? err.message : "Unable to load the review queue."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statusFilter, proteinFilter, offset, reloadToken]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    setPendingDecision(null);
    setSubmitError(null);
    setSuccess(null);
    apiClient
      .getReview(selectedId)
      .then((response) => {
        if (cancelled) return;
        setDetail(response);
        setRevisedStatement(response.revised_statement ?? "");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setDetail(null);
        setDetailError(
          err instanceof ApiClientError ? err.message : "Unable to load the review item."
        );
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const resolvedById = useMemo(() => {
    const map = new Map<string, ReviewItem["resolved_citations"][number]>();
    for (const citation of detail?.resolved_citations ?? []) map.set(citation.evidence_id, citation);
    return map;
  }, [detail]);

  const submitDecision = async () => {
    if (!detail || !pendingDecision) return;
    if (pendingDecision === "revised" && !revisedStatement.trim()) {
      setSubmitError("A revision requires a corrected statement.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setSuccess(null);
    try {
      const updated = await apiClient.submitReviewDecision(detail.finding_id, {
        decision: pendingDecision,
        reviewer: reviewer.trim() || null,
        notes: notes.trim() || null,
        revised_statement: pendingDecision === "revised" ? revisedStatement.trim() : null,
        expected_version: detail.version,
      });
      setDetail(updated);
      setPendingDecision(null);
      setNotes("");
      setSuccess("Decision recorded. The original finding and evidence are unchanged.");
      refreshList();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
        if (err.code === "REVIEW_CONFLICT") {
          try {
            setDetail(await apiClient.getReview(detail.finding_id));
          } catch {
            // Ignore reload failure; the error message already explains the conflict.
          }
        }
      } else {
        setSubmitError("Unable to record the decision.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitAnnotation = async () => {
    if (!detail || !annotationNotes.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    setSuccess(null);
    try {
      await apiClient.addReviewAnnotation(detail.finding_id, {
        notes: annotationNotes.trim(),
        reviewer: reviewer.trim() || null,
      });
      setDetail(await apiClient.getReview(detail.finding_id));
      setAnnotationNotes("");
      setSuccess("Annotation appended to the review history.");
      refreshList();
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError ? err.message : "Unable to append the annotation."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const hasNext = offset + items.length < total;

  return (
    <div className="space-y-6 pb-12">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Researcher-in-the-Loop • Append-Only Audit
        </span>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">
          Human Review &amp; Verification
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Review AI/system findings against their retrieved evidence. Decisions are recorded as an
          append-only audit trail and never modify the original finding or evidence. Approval of a
          finding does not imply every statement in its dossier is established.
        </p>
      </header>

      <section className="rounded border border-[#24262B] bg-[#101010]/90 p-4" aria-label="Review filters">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-zinc-400">
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              Review status
            </span>
            <select
              aria-label="Filter by review status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as ReviewStatus);
                setSelectedId(null);
                setOffset(0);
              }}
              className="h-10 rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100"
            >
              {(["pending", "approved", "rejected", "revised"] as ReviewStatus[]).map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-zinc-400">
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              Protein
            </span>
            <select
              aria-label="Filter by protein"
              value={proteinFilter}
              onChange={(event) => {
                setProteinFilter(event.target.value);
                setSelectedId(null);
                setOffset(0);
              }}
              className="h-10 rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100"
            >
              <option value="">All proteins</option>
              {proteins.map((protein) => (
                <option key={protein.id} value={protein.id}>
                  {protein.accession} — {protein.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {error && (
        <div className="space-y-3">
          <ErrorState title="Unable to load the review queue" message={error} />
          <button
            type="button"
            onClick={refreshList}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {!error && loading && items.length === 0 && <LoadingSkeleton rows={4} />}

      {!error && !loading && items.length === 0 && !detail && (
        <EmptyState
          badge="Queue Empty"
          title={`No findings are ${STATUS_LABELS[statusFilter].toLowerCase()}`}
          description="Findings enter this queue when AI synthesis or a deterministic analysis produces a reviewable conclusion. Nothing is shown unless it is persisted."
        />
      )}

      {!error && (items.length > 0 || detail) && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_1fr]">
          <section aria-label="Review queue" className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Review queue</h2>
              <span className="font-mono text-[10px] text-zinc-500">{total} item(s)</span>
            </div>
            <ul className="space-y-2">
              {items.map((item) => {
                const active = item.finding_id === selectedId;
                return (
                  <li key={item.finding_id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.finding_id)}
                      aria-pressed={active}
                      className={`w-full rounded border px-3 py-2.5 text-left ${
                        active
                          ? "border-[#DFFF00]/55 bg-[#DFFF00]/10"
                          : "border-[#24262B] bg-[#101010] hover:border-[#2C3038]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#DFFF00]">
                          AI / SYSTEM
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${SUPPORT_STYLES[item.support_status]}`}
                        >
                          {item.support_status}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-zinc-200">
                        {item.statement}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-zinc-600">
                        {item.finding_type} • v{item.version}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
              <button
                type="button"
                onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
                disabled={offset === 0}
                aria-label="Previous page"
                className="rounded border border-[#2A2D35] bg-[#15171B] px-2 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setOffset((value) => value + PAGE_SIZE)}
                disabled={!hasNext}
                aria-label="Next page"
                className="rounded border border-[#2A2D35] bg-[#15171B] px-2 py-1 disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>

          <section aria-label="Review detail" className="space-y-4">
            {detailError && <ErrorState title="Unable to load review item" message={detailError} />}
            {detailLoading && <LoadingSkeleton rows={4} />}

            {!detailLoading && detail && (
              <>
                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#DFFF00]">
                        AI / SYSTEM FINDING
                      </span>
                      <StatusBadge status={detail.review_status} />
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${SUPPORT_STYLES[detail.support_status]}`}
                      >
                        support: {detail.support_status}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-zinc-600">
                      Finding {detail.finding_id.slice(0, 8)}… • v{detail.version}
                    </span>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-zinc-100">{detail.statement}</p>
                  {detail.revised_statement && (
                    <div className="mt-2 rounded border border-[#00E5FF]/30 bg-[#00E5FF]/5 p-2">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
                        Researcher revision (original preserved)
                      </p>
                      <p className="mt-1 text-sm text-zinc-200">{detail.revised_statement}</p>
                    </div>
                  )}

                  {detail.uncertainties.length > 0 && (
                    <div className="mt-3">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Stated uncertainties
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
                        {detail.uncertainties.map((uncertainty, index) => (
                          <li key={index}>{uncertainty}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {detail.run && (
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#1A1C20] pt-2 font-mono text-[10px] text-zinc-500">
                      <span>Provider: {detail.run.model_name ?? "—"}</span>
                      <span>Prompt: {detail.run.prompt_version ?? "—"}</span>
                      <span>Algorithm: {detail.run.algorithm_version ?? "—"}</span>
                      <span>Run status: {detail.run.status}</span>
                    </div>
                  )}
                  {detail.protein_id && (
                    <Link
                      href={`/protein/${encodeURIComponent(detail.protein_id)}`}
                      className="mt-2 inline-block font-mono text-[11px] text-[#00E5FF] hover:underline"
                    >
                      Open associated protein record
                    </Link>
                  )}
                </div>

                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <h3 className="text-sm font-semibold text-white">
                    Supporting scientific evidence
                    <span className="ml-2 font-mono text-[10px] font-normal uppercase tracking-wider text-zinc-500">
                      retrieved, unmodified
                    </span>
                  </h3>
                  {detail.citations.length === 0 && (
                    <p className="mt-2 text-xs text-amber-300">
                      This finding has no evidence citations; it is explicitly insufficient.
                    </p>
                  )}
                  <ul className="mt-3 space-y-2">
                    {detail.citations.map((citation) => {
                      const resolved = resolvedById.get(citation.evidence_id);
                      return (
                        <li
                          key={citation.evidence_id}
                          className="rounded border border-[#1F2227] bg-[#0B0B0B] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[10px] text-zinc-500">
                              Evidence {citation.evidence_id.slice(0, 8)}…
                            </span>
                            {resolved?.evidence ? (
                              <Link
                                href={`/evidence/${encodeURIComponent(citation.evidence_id)}`}
                                className="font-mono text-[10px] text-[#00E5FF] hover:underline"
                              >
                                Open evidence record
                              </Link>
                            ) : (
                              <span className="font-mono text-[10px] text-rose-300">
                                Missing evidence record
                              </span>
                            )}
                          </div>
                          <blockquote className="mt-1.5 border-l-2 border-[#2A2D34] pl-3 text-xs italic text-zinc-300">
                            “{citation.quote}”
                          </blockquote>
                          {resolved?.evidence && (
                            <p className="mt-1.5 text-[11px] text-zinc-500">
                              {resolved.evidence.extracted_claim} · verification:{" "}
                              {resolved.evidence.verification_status}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {detail.missing_evidence_ids.length > 0 && (
                    <p className="mt-2 text-[11px] text-rose-300">
                      {detail.missing_evidence_ids.length} cited evidence record(s) could not be
                      resolved and are shown as missing — never fabricated.
                    </p>
                  )}
                </div>

                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <h3 className="text-sm font-semibold text-white">
                    Researcher decision
                    <span className="ml-2 font-mono text-[10px] font-normal uppercase tracking-wider text-zinc-500">
                      stored separately from evidence
                    </span>
                  </h3>

                  {submitError && (
                    <div className="mt-2">
                      <ErrorState title="Decision not recorded" message={submitError} />
                    </div>
                  )}
                  {success && (
                    <p role="status" className="mt-2 rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                      {success}
                    </p>
                  )}

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs text-zinc-400">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Reviewer (optional; recorded as “anonymous researcher” if blank)
                      </span>
                      <input
                        aria-label="Reviewer identity"
                        value={reviewer}
                        onChange={(event) => setReviewer(event.target.value)}
                        className="h-10 rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100"
                        placeholder="e.g. Dr. A. Researcher"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-zinc-400">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Notes
                      </span>
                      <input
                        aria-label="Decision notes"
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        className="h-10 rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100"
                        placeholder="Rationale for the decision"
                      />
                    </label>
                  </div>

                  {pendingDecision === "revised" && (
                    <label className="mt-3 flex flex-col gap-1 text-xs text-zinc-400">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Revised statement (required)
                      </span>
                      <textarea
                        aria-label="Revised statement"
                        value={revisedStatement}
                        onChange={(event) => setRevisedStatement(event.target.value)}
                        rows={3}
                        className="rounded border border-[#282B31] bg-[#0B0B0B] px-3 py-2 text-sm text-zinc-100"
                      />
                    </label>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDecision("approved");
                        setSubmitError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold ${
                        pendingDecision === "approved"
                          ? "border-emerald-400 bg-emerald-400 text-[#050505]"
                          : "border-emerald-500/50 bg-emerald-500/10 text-emerald-200"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDecision("rejected");
                        setSubmitError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold ${
                        pendingDecision === "rejected"
                          ? "border-rose-400 bg-rose-400 text-[#050505]"
                          : "border-rose-500/50 bg-rose-500/10 text-rose-200"
                      }`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDecision("revised");
                        setSubmitError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold ${
                        pendingDecision === "revised"
                          ? "border-[#00E5FF] bg-[#00E5FF] text-[#050505]"
                          : "border-[#00E5FF]/50 bg-[#00E5FF]/10 text-[#00E5FF]"
                      }`}
                    >
                      Request revision
                    </button>
                    <button
                      type="button"
                      onClick={submitDecision}
                      disabled={!pendingDecision || submitting}
                      className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-3 py-1.5 text-xs font-semibold text-[#050505] disabled:opacity-40"
                    >
                      {submitting ? "Recording…" : "Confirm decision"}
                    </button>
                  </div>

                  <div className="mt-4 border-t border-[#1A1C20] pt-3">
                    <label className="flex flex-col gap-1 text-xs text-zinc-400">
                      <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" /> Add annotation
                        (does not change the decision)
                      </span>
                      <textarea
                        aria-label="Annotation notes"
                        value={annotationNotes}
                        onChange={(event) => setAnnotationNotes(event.target.value)}
                        rows={2}
                        className="rounded border border-[#282B31] bg-[#0B0B0B] px-3 py-2 text-sm text-zinc-100"
                        placeholder="A qualifier or additional context"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={submitAnnotation}
                      disabled={!annotationNotes.trim() || submitting}
                      className="mt-2 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-40"
                    >
                      Append annotation
                    </button>
                  </div>
                </div>

                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <h3 className="text-sm font-semibold text-white">
                    Review history
                    <span className="ml-2 font-mono text-[10px] font-normal uppercase tracking-wider text-zinc-500">
                      append-only
                    </span>
                  </h3>
                  {detail.history.length === 0 ? (
                    <p className="mt-2 text-xs text-zinc-500">No decisions or annotations yet.</p>
                  ) : (
                    <ol className="mt-2 space-y-2">
                      {detail.history.map((entry) => (
                        <HistoryRow key={entry.id} entry={entry} />
                      ))}
                    </ol>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}