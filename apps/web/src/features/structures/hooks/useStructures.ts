"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchStructuresList } from "@/features/structures/api/structure-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { PaginatedResponse, Structure } from "@/types/api";

export interface UseStructuresResult {
  structures: Structure[];
  total: number;
  isLoading: boolean;
  error: ApiClientError | null;
  reload: () => Promise<void>;
}

/**
 * List persisted structures for a protein (`GET /api/v1/structures?protein_id=`).
 *
 * Requests are abortable and keyed by protein id so a fast protein switch can
 * never overwrite a newer selection with stale structure rows.
 */
export function useStructures(
  proteinId: string | null | undefined,
  limit = 100,
  offset = 0
): UseStructuresResult {
  const [data, setData] = useState<PaginatedResponse<Structure> | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(proteinId));
  const [error, setError] = useState<ApiClientError | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!proteinId) {
        setData(null);
        setError(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const res = await fetchStructuresList(proteinId, limit, offset, signal);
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
    structures: data?.items ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    reload,
  };
}
