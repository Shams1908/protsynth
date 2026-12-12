"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchDossiersList } from "@/features/dossiers/api/dossier-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { Dossier, PaginatedResponse } from "@/types/api";

export interface UseDossiersResult {
  dossiers: Dossier[];
  total: number;
  isLoading: boolean;
  error: ApiClientError | null;
  refresh: () => Promise<void>;
}

export function useDossiers(
  limit = 20,
  offset = 0,
  proteinId: string | null = null
): UseDossiersResult {
  const [data, setData] = useState<PaginatedResponse<Dossier> | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiClientError | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchDossiersList(limit, offset, proteinId, signal);
        if (!signal?.aborted) {
          setData(res);
        }
      } catch (err) {
        if (signal?.aborted) return;
        const normalized = normalizeUnknownApiError(err);
        if (normalized.code !== "REQUEST_ABORTED") {
          setError(normalized);
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [limit, offset, proteinId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  return {
    dossiers: data?.items ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    refresh,
  };
}
