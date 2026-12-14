"use client";

import { RefreshCw, ShieldAlert } from "lucide-react";

import type { ApiClientError } from "@/lib/api/errors";
import type { ClaimCategory, EvidenceSummary, VerificationStatus } from "@/types/api";

interface EvidenceSummaryBarProps {
  summary: EvidenceSummary | null;
  isLoading: boolean;
  error: ApiClientError | null;
  onRetry?: () => void;
  activeStatus: VerificationStatus | null;
  activeCategory: ClaimCategory | null;
  onSelectStatus: (status: VerificationStatus | null) => void;
  onSelectCategory: (category: ClaimCategory | null) => void;
}

const STATUS_ITEMS: Array<{
  key: VerificationStatus;
  label: string;
  accent: string;
}> = [
  { key: "unverified", label: "Unverified", accent: "text-amber-300" },
  { key: "verified", label: "Verified", accent: "text-emerald-300" },
  { key: "rejected", label: "Rejected", accent: "text-rose-300" },
  { key: "disputed", label: "Disputed", accent: "text-[#00E5FF]" },
];

const CATEGORY_ITEMS: Array<{ key: ClaimCategory; label: string }> = [
  { key: "construct", label: "Construct" },
  { key: "mutation", label: "Mutation" },
  { key: "expression_host", label: "Expression Host" },
  { key: "experimental_condition", label: "Exp. Condition" },
  { key: "other", label: "Other" },
];

export function EvidenceSummaryBar({
  summary,
  isLoading,
  error,
  onRetry,
  activeStatus,
  activeCategory,
  onSelectStatus,
  onSelectCategory,
}: EvidenceSummaryBarProps) {
  if (error) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
        <span>Unable to load aggregated evidence counts: {error.message}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded border border-rose-400/40 px-2.5 py-1 font-mono text-[11px] text-rose-100 hover:bg-rose-500/20"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Retry counts
          </button>
        )}
      </div>
    );
  }

  const total = summary?.total ?? 0;

  return (
    <section
      aria-label="Evidence overview counts"
      className="space-y-3 rounded border border-[#1E2127] bg-[#101216] p-4"
    >
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => onSelectStatus(null)}
          className={`rounded border p-3 text-left transition-colors ${
            activeStatus === null
              ? "border-[#DFFF00]/60 bg-[#15171B]"
              : "border-[#22252C] bg-[#0B0B0B] hover:border-[#2E323C]"
          }`}
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Total Claims
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-white">
            {isLoading ? "…" : total}
          </div>
        </button>

        {STATUS_ITEMS.map((item) => {
          const count = summary?.by_verification_status?.[item.key] ?? 0;
          const isActive = activeStatus === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectStatus(isActive ? null : item.key)}
              className={`rounded border p-3 text-left transition-colors ${
                isActive
                  ? "border-[#DFFF00]/60 bg-[#15171B]"
                  : "border-[#22252C] bg-[#0B0B0B] hover:border-[#2E323C]"
              }`}
            >
              <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                {item.label}
              </div>
              <div className={`mt-1 font-mono text-xl font-semibold ${item.accent}`}>
                {isLoading ? "…" : count}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1C1F26] pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            By Category:
          </span>
          {CATEGORY_ITEMS.map((cat) => {
            const count = summary?.by_claim_category?.[cat.key] ?? 0;
            const isActive = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => onSelectCategory(isActive ? null : cat.key)}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  isActive
                    ? "border-[#DFFF00] bg-[#DFFF00]/15 text-[#DFFF00]"
                    : "border-[#262A33] bg-[#0B0B0B] text-zinc-300 hover:border-zinc-500"
                }`}
              >
                <span>{cat.label}</span>
                <span className="text-zinc-500">{isLoading ? "…" : count}</span>
              </button>
            );
          })}
        </div>

        <p className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            Extraction confidence is automated and separate from human scientific verification.
          </span>
        </p>
      </div>
    </section>
  );
}
