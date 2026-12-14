"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { apiClient } from "@/lib/api/client";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { ReviewItem } from "@/types/api";

export interface UseRecentFindingsResult {
  findings: ReviewItem[];
  total: number;
  isLoading: boolean;
  error: ApiClientError | null;
  refresh: () => Promise<void>;
}

/**
 * Fetch persisted synthesis findings from the human review queue
 * (`GET /api/v1/reviews`). Sequence-guarded and abortable so overlapping
 * refreshes never overwrite newer responses.
 */
export function useRecentFindings(limit = 4): UseRecentFindingsResult {
  const [findings, setFindings] = useState<ReviewItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiClientError | null>(null);
  const requestSeqRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (externalSignal?: AbortSignal) => {
      activeControllerRef.current?.abort();
      const controller = new AbortController();
      activeControllerRef.current = controller;

      const onExternalAbort = () => controller.abort();
      if (externalSignal) {
        if (externalSignal.aborted) {
          controller.abort();
        } else {
          externalSignal.addEventListener("abort", onExternalAbort, { once: true });
        }
      }

      const seq = (requestSeqRef.current += 1);
      setIsLoading(true);
      setError(null);

      try {
        const res = await apiClient.listReviews({ limit, offset: 0 }, controller.signal);
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setFindings(res.items);
          setTotal(res.total);
        }
      } catch (err) {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        const normalized = normalizeUnknownApiError(err);
        if (normalized.code !== "REQUEST_ABORTED") {
          setFindings([]);
          setTotal(0);
          setError(normalized);
        }
      } finally {
        externalSignal?.removeEventListener("abort", onExternalAbort);
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [limit]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => {
      controller.abort();
      activeControllerRef.current?.abort();
    };
  }, [load]);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  return { findings, total, isLoading, error, refresh };
}
