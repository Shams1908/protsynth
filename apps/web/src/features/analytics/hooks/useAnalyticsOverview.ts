"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { apiClient } from "@/lib/api/client";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { AnalyticsOverview } from "@/types/api";

export interface UseAnalyticsOverviewResult {
  overview: AnalyticsOverview | null;
  isLoading: boolean;
  error: ApiClientError | null;
  refresh: () => Promise<void>;
}

/**
 * Fetch database-derived distribution analytics (`GET /api/v1/analytics/overview`).
 * Sequence-guarded and abortable so overlapping refreshes never overwrite newer data.
 */
export function useAnalyticsOverview(): UseAnalyticsOverviewResult {
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiClientError | null>(null);
  const requestSeqRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async (externalSignal?: AbortSignal) => {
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
      const data = await apiClient.getAnalyticsOverview(controller.signal);
      if (!controller.signal.aborted && seq === requestSeqRef.current) {
        setOverview(data);
      }
    } catch (err) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;
      const normalized = normalizeUnknownApiError(err);
      if (normalized.code !== "REQUEST_ABORTED") {
        setOverview(null);
        setError(normalized);
      }
    } finally {
      externalSignal?.removeEventListener("abort", onExternalAbort);
      if (!controller.signal.aborted && seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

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

  return { overview, isLoading, error, refresh };
}
