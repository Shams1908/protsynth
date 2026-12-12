"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchDashboardSummary } from "@/features/dashboard/api/dashboard-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { DashboardSummary } from "@/types/api";

export interface UseDashboardSummaryResult {
  summary: DashboardSummary | null;
  isLoading: boolean;
  error: ApiClientError | null;
  refresh: () => Promise<void>;
}

export function useDashboardSummary(): UseDashboardSummaryResult {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiClientError | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchDashboardSummary(signal);
      if (!signal?.aborted) {
        setSummary(res);
      }
    } catch (err) {
      if (signal?.aborted) return;
      const normalized = normalizeUnknownApiError(err);
      if (normalized.code !== "REQUEST_ABORTED") {
        setSummary(null);
        setError(normalized);
      }
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  return { summary, isLoading, error, refresh };
}
