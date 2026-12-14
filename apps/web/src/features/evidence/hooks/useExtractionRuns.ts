"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchExtractionRuns } from "@/features/evidence/api/evidence-api";
import { apiClient } from "@/lib/api/client";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { ExtractionRun, PaginatedResponse } from "@/types/api";

export interface UseExtractionRunsResult {
  runs: ExtractionRun[];
  total: number;
  isLoading: boolean;
  error: ApiClientError | null;
  reload: () => Promise<void>;
}

/**
 * List persisted evidence extraction runs for a protein
 * (`GET /api/v1/proteins/{protein_id}/extraction-runs`).
 */
export function useExtractionRuns(
  proteinId: string | null | undefined,
  limit = 20,
  offset = 0
): UseExtractionRunsResult {
  const [data, setData] = useState<PaginatedResponse<ExtractionRun> | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(proteinId));
  const [error, setError] = useState<ApiClientError | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!proteinId || typeof apiClient.listExtractionRuns !== "function") {
        setData(null);
        setError(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const res = await fetchExtractionRuns(proteinId, limit, offset, signal);
        if (!signal?.aborted) {
          setData(res);
        }
      } catch (err) {
        if (signal?.aborted) return;
        const normalized = normalizeUnknownApiError(err);
        if (normalized.code !== "REQUEST_ABORTED") {
          setData(null);
          setError(normalized);
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [proteinId, limit, offset]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const reload = useCallback(async () => {
    await load();
  }, [load]);

  return {
    runs: data?.items ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    reload,
  };
}
