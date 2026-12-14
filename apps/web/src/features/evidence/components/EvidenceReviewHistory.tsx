"use client";

import { History } from "lucide-react";

import type { EvidenceReviewHistoryEntry } from "@/types/api";

interface EvidenceReviewHistoryProps {
  history: EvidenceReviewHistoryEntry[];
}

function formatTimestamp(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString();
  } catch {
    return iso;
  }
}

/**
 * Append-only researcher review audit trail.
 * Renders only persisted ReviewRecord entries returned by the backend.
 */
export function EvidenceReviewHistory({ history }: EvidenceReviewHistoryProps) {
  return (
    <section className="ps-panel space-y-3 rounded p-4" aria-label="Review history">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
          <History className="h-3.5 w-3.5 text-[#DFFF00]" aria-hidden="true" />
          <span>Review History ({history.length})</span>
        </h2>
        <span className="font-mono text-[10px] text-zinc-500">Append-only audit trail</span>
      </div>

      {history.length === 0 ? (
        <p className="text-xs text-zinc-500">
          No researcher review decisions, annotations, or corrections have been recorded yet.
        </p>
      ) : (
        <ol className="space-y-2.5">
          {history.map((entry) => (
            <li
              key={entry.id}
              className="rounded border border-[#22252C] bg-[#0B0B0B] p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                  <span className="rounded border border-[#2C3038] bg-[#15171B] px-1.5 py-0.5 uppercase text-zinc-200">
                    {entry.record_type}
                  </span>
                  <span className="text-zinc-300">
                    {entry.previous_status ?? "unverified"} →{" "}
                    <strong className="text-[#DFFF00]">{entry.review_status}</strong>
                  </span>
                  {entry.reviewer && (
                    <span className="text-zinc-400">by {entry.reviewer}</span>
                  )}
                </div>
                <time className="font-mono text-[10px] text-zinc-500">
                  {formatTimestamp(entry.reviewed_at)}
                </time>
              </div>

              {entry.review_notes && (
                <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">
                  {entry.review_notes}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
