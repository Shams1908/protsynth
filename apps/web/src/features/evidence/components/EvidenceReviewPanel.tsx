"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, RefreshCw } from "lucide-react";

import {
  buildValidatedCorrectedPayload,
  createCorrectionDraft,
  EvidenceCorrectionForm,
  type CorrectionDraft,
} from "@/features/evidence/components/EvidenceCorrectionForm";
import { useEvidenceReview } from "@/features/evidence/hooks/useEvidenceReview";
import { normalizeUnknownApiError } from "@/lib/api/errors";
import type {
  EvidenceDetail,
  EvidenceReviewDecision,
  EvidenceReviewRequest,
} from "@/types/api";

interface EvidenceReviewPanelProps {
  evidence: EvidenceDetail;
  onUpdated: (updated: EvidenceDetail) => void;
  onReloadEvidence: () => Promise<void>;
}

export function EvidenceReviewPanel({
  evidence,
  onUpdated,
  onReloadEvidence,
}: EvidenceReviewPanelProps) {
  const { isSubmitting, error, isConflict, submit, clearError } = useEvidenceReview();

  const [reviewer, setReviewer] = useState("");
  const [notes, setNotes] = useState("");
  const [decision, setDecision] = useState<EvidenceReviewDecision | "">("");
  const [includeCorrection, setIncludeCorrection] = useState(false);
  const [correctionDraft, setCorrectionDraft] = useState<CorrectionDraft>(() =>
    createCorrectionDraft(
      evidence.corrected_payload ?? evidence.structured_payload,
      evidence.source_excerpt ?? evidence.extracted_claim
    )
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [pendingPayload, setPendingPayload] = useState<EvidenceReviewRequest | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isReloadingConflict, setIsReloadingConflict] = useState(false);
  const [reloadError, setReloadError] = useState<string | null>(null);

  const prevEvidenceIdRef = useRef(evidence.id);

  // Reset form ONLY when switching to a different evidence record ID.
  // Never wipe unsaved drafts on initial mount or when reloading the SAME record after a 409 conflict.
  useEffect(() => {
    if (prevEvidenceIdRef.current === evidence.id) return;
    prevEvidenceIdRef.current = evidence.id;
    setNotes("");
    setDecision("");
    setIncludeCorrection(false);
    setCorrectionDraft(
      createCorrectionDraft(
        evidence.corrected_payload ?? evidence.structured_payload,
        evidence.source_excerpt ?? evidence.extracted_claim
      )
    );
    setValidationError(null);
    setPendingPayload(null);
    setSuccessMessage(null);
    setReloadError(null);
    clearError();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidence.id]);

  // L1: Dismiss pending confirmation dialog on Escape without submitting or clearing draft.
  useEffect(() => {
    if (!pendingPayload) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPendingPayload(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingPayload]);

  const currentVersion = evidence.version ?? 0;
  const resultingStatus = decision || evidence.verification_status;
  const isConsequential = decision !== "" || includeCorrection;

  const buildRequest = (): EvidenceReviewRequest | null => {
    setValidationError(null);
    setSuccessMessage(null);

    const trimmedNotes = notes.trim();
    const trimmedReviewer = reviewer.trim();

    if (!decision && !trimmedNotes && !includeCorrection) {
      setValidationError(
        "Provide a verification decision, review notes, or a structured payload correction before submitting."
      );
      return null;
    }

    let correctedPayload: Record<string, unknown> | undefined;
    if (includeCorrection) {
      const built = buildValidatedCorrectedPayload(evidence.claim_category, correctionDraft);
      if (!built.ok) {
        setValidationError(built.error);
        return null;
      }
      correctedPayload = built.payload;
    }

    const req: EvidenceReviewRequest = {
      expected_version: currentVersion,
    };
    if (decision) req.decision = decision;
    if (trimmedReviewer) req.reviewer = trimmedReviewer;
    if (trimmedNotes) req.notes = trimmedNotes;
    if (correctedPayload) req.corrected_payload = correctedPayload;
    return req;
  };

  const executeSubmit = async (req: EvidenceReviewRequest) => {
    setValidationError(null);
    setSuccessMessage(null);
    const result = await submit(evidence.id, req);

    if (result.ok) {
      setPendingPayload(null);
      setNotes("");
      setDecision("");
      setIncludeCorrection(false);
      setCorrectionDraft(
        createCorrectionDraft(
          result.data.corrected_payload ?? result.data.structured_payload,
          result.data.source_excerpt ?? result.data.extracted_claim
        )
      );
      setSuccessMessage(
        `Review saved (status: ${result.data.verification_status}, version v${result.data.version ?? currentVersion + 1}).`
      );
      onUpdated(result.data);
    } else if (!("duplicateBlocked" in result)) {
      // Keep confirmation closed so user can inspect error or reload while preserving draft
      setPendingPayload(null);
    }
  };

  const handlePrimaryClick = () => {
    if (isSubmitting) return;
    const req = buildRequest();
    if (!req) return;

    if (isConsequential) {
      setPendingPayload(req);
      return;
    }

    void executeSubmit(req);
  };

  const handleConfirmSubmit = () => {
    if (!pendingPayload || isSubmitting) return;
    // Always attach latest evidence.version in case user reloaded before confirming
    void executeSubmit({ ...pendingPayload, expected_version: currentVersion });
  };

  const handleReloadKeepingDraft = async () => {
    setIsReloadingConflict(true);
    setReloadError(null);
    try {
      await onReloadEvidence();
      clearError();
      setPendingPayload(null);
    } catch (err) {
      const normalized = normalizeUnknownApiError(err);
      setReloadError(
        `Unable to reload latest evidence (${normalized.code}): ${normalized.message}. Your unsaved draft has been preserved.`
      );
    } finally {
      setIsReloadingConflict(false);
    }
  };

  return (
    <section
      aria-label="Researcher review workflow"
      className="ps-panel space-y-4 rounded p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2026] pb-3">
        <h2 className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
          <ClipboardCheck className="h-4 w-4 text-[#DFFF00]" aria-hidden="true" />
          <span>Researcher Review &amp; Correction</span>
        </h2>
        <span className="font-mono text-[10px] text-zinc-500">
          Optimistic Lock Version: v{currentVersion}
        </span>
      </div>

      {isConflict && error && (
        <div
          role="alert"
          className="space-y-2.5 rounded border border-amber-500/50 bg-amber-500/10 p-3 text-xs text-amber-100"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-mono text-[11px] font-semibold uppercase text-amber-200">
                Version Conflict (HTTP 409 REVIEW_CONFLICT)
              </div>
              <p className="text-amber-100/90">
                {error.message} Reload the latest evidence record to pick up the current version.
                Your unsaved review notes and correction draft will be preserved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleReloadKeepingDraft()}
            disabled={isReloadingConflict}
            className="inline-flex items-center gap-1.5 rounded border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 font-mono text-[11px] font-medium text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isReloadingConflict
              ? "Reloading latest evidence..."
              : "Reload latest evidence (keep my draft)"}
          </button>
          {reloadError && (
            <p role="alert" className="text-xs text-rose-200">
              {reloadError}
            </p>
          )}
        </div>
      )}

      {!isConflict && error && (
        <div
          role="alert"
          className="rounded border border-rose-500/45 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <strong className="font-mono uppercase">{error.code}:</strong> {error.message}{" "}
          <span className="text-rose-300/80">Your unsaved draft has been preserved.</span>
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded border border-rose-500/45 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          {validationError}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded border border-emerald-500/45 bg-emerald-500/10 p-3 text-xs text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Verification Decision
          </span>
          <select
            aria-label="Verification Decision"
            value={decision}
            onChange={(e) => {
              setDecision(e.target.value as EvidenceReviewDecision | "");
              setPendingPayload(null);
            }}
            disabled={isSubmitting}
            className="h-9 rounded border border-[#282B31] bg-[#0B0B0B] px-2.5 font-mono text-xs text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none disabled:opacity-50"
          >
            <option value="">Keep current status ({evidence.verification_status})</option>
            <option value="verified">Verify (mark scientifically verified)</option>
            <option value="rejected">Reject (mark invalid / unsupported)</option>
            <option value="disputed">Dispute (flag conflicting evidence)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Reviewer Name / Identifier
          </span>
          <input
            type="text"
            value={reviewer}
            onChange={(e) => setReviewer(e.target.value)}
            disabled={isSubmitting}
            placeholder="e.g. Dr. Jane Doe"
            className="h-9 rounded border border-[#282B31] bg-[#0B0B0B] px-2.5 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-[#DFFF00]/65 focus:outline-none disabled:opacity-50"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-xs text-zinc-400">
        <span className="font-mono text-[10px] uppercase text-zinc-500">
          Review Notes / Annotation
        </span>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={isSubmitting}
          placeholder="Document rationale, experimental caveats, or source-text discrepancies..."
          className="w-full rounded border border-[#282B31] bg-[#0B0B0B] p-2.5 text-xs text-zinc-100 placeholder-zinc-600 focus:border-[#DFFF00]/65 focus:outline-none disabled:opacity-50"
        />
      </label>

      <div className="space-y-3 rounded border border-[#22252C] bg-[#0D0F13] p-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
          <input
            type="checkbox"
            checked={includeCorrection}
            onChange={(e) => {
              setIncludeCorrection(e.target.checked);
              setPendingPayload(null);
            }}
            disabled={isSubmitting}
            className="h-4 w-4 accent-[#DFFF00]"
          />
          <span className="font-mono text-[11px] uppercase tracking-wider">
            Attach Typed Structured-Payload Correction
          </span>
        </label>

        {includeCorrection && (
          <div className="space-y-2 border-t border-[#1E2128] pt-3">
            <p className="text-[11px] text-zinc-400">
              Corrections are stored in <code className="text-zinc-200">corrected_payload</code>{" "}
              while preserving the original automated extraction intact.
            </p>
            <EvidenceCorrectionForm
              category={evidence.claim_category}
              draft={correctionDraft}
              onChange={(next) => {
                setCorrectionDraft(next);
                setPendingPayload(null);
              }}
              disabled={isSubmitting}
            />
          </div>
        )}
      </div>

      {/* Resulting status preview */}
      <div
        data-testid="resulting-status-preview"
        className="rounded border border-[#22252C] bg-[#0B0B0B] px-3 py-2.5 font-mono text-[11px] text-zinc-300"
      >
        <div>
          Resulting verification status:{" "}
          <span className="text-zinc-400">{evidence.verification_status}</span> →{" "}
          <strong className="uppercase text-[#DFFF00]">{resultingStatus}</strong>
        </div>
        {includeCorrection && !decision && (
          <div className="mt-1 text-[10px] text-amber-300">
            Submitting a correction without an explicit decision preserves the current status (
            {evidence.verification_status}) and does not automatically verify this claim.
          </div>
        )}
      </div>

      {/* Confirmation dialog for consequential actions */}
      {pendingPayload ? (
        <div
          role="dialog"
          aria-label="Confirm review submission"
          className="space-y-3 rounded border border-[#DFFF00]/55 bg-[#13160E] p-3.5 text-xs"
        >
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#DFFF00]">
            Confirm Consequential Review Action
          </div>
          <ul className="space-y-1 font-mono text-[11px] text-zinc-300">
            <li>
              Decision:{" "}
              <strong>{pendingPayload.decision ?? "None (preserve current status)"}</strong>
            </li>
            <li>
              Resulting verification status:{" "}
              <strong className="uppercase text-[#DFFF00]">{resultingStatus}</strong>
            </li>
            <li>
              Structured payload correction:{" "}
              <strong>{pendingPayload.corrected_payload ? "Yes" : "No"}</strong>
            </li>
            <li>
              Expected version: <strong>v{currentVersion}</strong>
            </li>
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmSubmit}
              disabled={isSubmitting}
              className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-1.5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
            >
              {isSubmitting ? "Submitting..." : "Confirm & Submit Review"}
            </button>
            <button
              type="button"
              onClick={() => setPendingPayload(null)}
              disabled={isSubmitting}
              className="rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handlePrimaryClick}
            disabled={isSubmitting}
            className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
          >
            {isSubmitting
              ? "Submitting..."
              : isConsequential
                ? "Review & Confirm Submission"
                : "Submit Annotation"}
          </button>
        </div>
      )}
    </section>
  );
}
