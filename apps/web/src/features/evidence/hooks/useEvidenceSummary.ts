"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchEvidenceSummary } from "@/features/evidence/api/evidence-api";
import { apiClient } from "@/lib/api/client";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { EvidenceEntityType, EvidenceSummary } from "@/types/api";

export interface UseEvidenceSummaryResult {
  summary: EvidenceSummary | null;
  isLoading: boolean;
  error: ApiClientError | null;
  reload: () => Promise<void>;
}

/**
 * Fetch database-aggregated evidence counts for an entity
 * (`GET /api/v1/evidence/summary`).
 */
export function useEvidenceSummary(
  entityId: string | null | undefined,
  entityType: EvidenceEntityType = "protein"
): UseEvidenceSummaryResult {
  const [summary, setSummary] = useState<EvidenceSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(entityId));
  const [error, setError] = useState<ApiClientError | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!entityId || typeof apiClient.getEvidenceSummary !== "function") {
        setSummary(null);
        setError(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const res = await fetchEvidenceSummary(entityType, entityId, signal);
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
    },
    [entityId, entityType]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const reload = useCallback(async () => {
    await load();
  }, [load]);

  return { summary, isLoading, error, reload };
}
