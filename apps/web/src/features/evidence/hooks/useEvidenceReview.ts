"use client";

import { useCallback, useRef, useState } from "react";

import { submitEvidenceReview } from "@/features/evidence/api/evidence-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { EvidenceDetail, EvidenceReviewRequest } from "@/types/api";

export type EvidenceReviewSubmitResult =
  | { ok: true; data: EvidenceDetail }
  | { ok: false; error: ApiClientError; isConflict: boolean }
  | { ok: false; duplicateBlocked: true };

export interface UseEvidenceReviewResult {
  isSubmitting: boolean;
  error: ApiClientError | null;
  isConflict: boolean;
  submit: (
    evidenceId: string,
    payload: EvidenceReviewRequest
  ) => Promise<EvidenceReviewSubmitResult>;
  clearError: () => void;
}

/**
 * Submit a researcher review action (decision, annotation, or typed correction)
 * with synchronous duplicate-submission locking and explicit 409 conflict detection.
 */
export function useEvidenceReview(): UseEvidenceReviewResult {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [isConflict, setIsConflict] = useState(false);
  const inFlightRef = useRef(false);

  const submit = useCallback(
    async (
      evidenceId: string,
      payload: EvidenceReviewRequest
    ): Promise<EvidenceReviewSubmitResult> => {
      if (inFlightRef.current) {
        return { ok: false, duplicateBlocked: true };
      }

      inFlightRef.current = true;
      setIsSubmitting(true);
      setError(null);
      setIsConflict(false);

      try {
        const updated = await submitEvidenceReview(evidenceId, payload);
        return { ok: true, data: updated };
      } catch (err) {
        const normalized = normalizeUnknownApiError(err);
        const conflict = normalized.status === 409 || normalized.code === "REVIEW_CONFLICT";
        setError(normalized);
        setIsConflict(conflict);
        return { ok: false, error: normalized, isConflict: conflict };
      } finally {
        inFlightRef.current = false;
        setIsSubmitting(false);
      }
    },
    []
  );

  const clearError = useCallback(() => {
    setError(null);
    setIsConflict(false);
  }, []);

  return { isSubmitting, error, isConflict, submit, clearError };
}
