"use client";

import type {
  AssertionMode,
  ClaimCategory,
  ExtractionRunStatus,
  VerificationStatus,
} from "@/types/api";

const STATUS_STYLES: Record<VerificationStatus, string> = {
  unverified: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  verified: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  rejected: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  disputed: "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]",
};

const CATEGORY_LABELS: Record<ClaimCategory, string> = {
  construct: "Construct",
  mutation: "Mutation",
  expression_host: "Expression Host",
  experimental_condition: "Exp. Condition",
  other: "Other",
};

const CATEGORY_STYLES: Record<ClaimCategory, string> = {
  construct: "border-[#00E5FF]/35 bg-[#00E5FF]/10 text-[#00E5FF]",
  mutation: "border-violet-400/35 bg-violet-500/10 text-violet-300",
  expression_host: "border-teal-400/35 bg-teal-500/10 text-teal-300",
  experimental_condition: "border-sky-400/35 bg-sky-500/10 text-sky-300",
  other: "border-[#2A2D34] bg-[#15171B] text-zinc-300",
};

const RUN_STATUS_STYLES: Record<ExtractionRunStatus, string> = {
  queued: "border-zinc-600/50 bg-zinc-800/40 text-zinc-300",
  running: "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]",
  completed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  failed: "border-rose-500/40 bg-rose-500/10 text-rose-300",
};

export function VerificationStatusBadge({ status }: { status: VerificationStatus }) {
  const cls = STATUS_STYLES[status] ?? "border-[#2A2D34] bg-[#15171B] text-zinc-300";
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${cls}`}
    >
      {status}
    </span>
  );
}

export function ClaimCategoryBadge({
  category,
  fallbackType,
}: {
  category?: ClaimCategory | null;
  fallbackType?: string;
}) {
  if (!category) {
    return (
      <span className="inline-flex items-center rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
        {fallbackType ?? "uncategorized"}
      </span>
    );
  }
  const cls = CATEGORY_STYLES[category] ?? CATEGORY_STYLES.other;
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${cls}`}
    >
      {CATEGORY_LABELS[category] ?? category}
    </span>
  );
}

export function CorrectedByResearcherBadge() {
  return (
    <span className="inline-flex items-center rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#DFFF00]">
      Corrected by Researcher
    </span>
  );
}

export function AssertionModeBadge({ mode }: { mode?: AssertionMode }) {
  if (!mode) return null;
  const cls =
    mode === "explicit"
      ? "border-zinc-700 bg-[#15171B] text-zinc-300"
      : "border-amber-500/35 bg-amber-500/10 text-amber-200";
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${cls}`}
    >
      {mode}
    </span>
  );
}

export function ExtractionRunStatusBadge({ status }: { status: ExtractionRunStatus }) {
  const cls = RUN_STATUS_STYLES[status] ?? RUN_STATUS_STYLES.queued;
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${cls}`}
    >
      {status}
    </span>
  );
}

export function getCategoryLabel(category: ClaimCategory): string {
  return CATEGORY_LABELS[category] ?? category;
}
