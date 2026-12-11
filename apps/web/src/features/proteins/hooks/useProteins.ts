"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchProteinsList } from "@/features/proteins/api/protein-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { PaginatedResponse, Protein } from "@/types/api";

export interface UseProteinsOptions {
  limit?: number;
  offset?: number;
  enabled?: boolean;
}

export interface UseProteinsResult {
  proteins: Protein[];
  total: number;
  limit: number;
  offset: number;
  isLoading: boolean;
  error: ApiClientError | null;
  hasFetched: boolean;
  refresh: () => Promise<void>;
}

export function useProteins(options: UseProteinsOptions = {}): UseProteinsResult {
  const { limit = 20, offset = 0, enabled = true } = options;

  const [data, setData] = useState<PaginatedResponse<Protein> | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [hasFetched, setHasFetched] = useState<boolean>(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchProteinsList(limit, offset, signal);
        if (!signal?.aborted) {
          setData(res);
          setHasFetched(true);
        }
      } catch (err) {
        if (signal?.aborted) return;
        const normalized = normalizeUnknownApiError(err);
        if (normalized.code !== "REQUEST_ABORTED") {
          setError(normalized);
          setHasFetched(true);
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [limit, offset]
  );

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [enabled, load]);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  return {
    proteins: data?.items ?? [],
    total: data?.total ?? 0,
    limit: data?.limit ?? limit,
    offset: data?.offset ?? offset,
    isLoading,
    error,
    hasFetched,
    refresh,
  };
}
