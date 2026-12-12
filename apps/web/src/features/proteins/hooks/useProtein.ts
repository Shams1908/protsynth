"use client";

import { useCallback, useEffect, useState } from "react";

import {
  resolveProteinByIdentifier,
  type ResolvedProteinDetail,
} from "@/features/proteins/api/protein-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { Protein } from "@/types/api";

export interface UseProteinResult {
  protein: Protein | null;
  resolvedVia: ResolvedProteinDetail["resolvedVia"] | null;
  isLoading: boolean;
  error: ApiClientError | null;
  reload: () => Promise<void>;
}

export function useProtein(identifier: string | null | undefined): UseProteinResult {
  const [protein, setProtein] = useState<Protein | null>(null);
  const [resolvedVia, setResolvedVia] =
    useState<ResolvedProteinDetail["resolvedVia"] | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(identifier));
  const [error, setError] = useState<ApiClientError | null>(null);

  const fetchTarget = useCallback(
    async (signal?: AbortSignal) => {
      if (!identifier || !identifier.trim()) {
        setProtein(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const result = await resolveProteinByIdentifier(identifier, signal);
        if (!signal?.aborted) {
          setProtein(result.protein);
          setResolvedVia(result.resolvedVia);
        }
      } catch (err) {
        if (signal?.aborted) return;
        const normalized = normalizeUnknownApiError(err);
        if (normalized.code !== "REQUEST_ABORTED") {
          setProtein(null);
          setResolvedVia(null);
          setError(normalized);
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [identifier]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchTarget(controller.signal);
    return () => controller.abort();
  }, [fetchTarget]);

  const reload = useCallback(async () => {
    await fetchTarget();
  }, [fetchTarget]);

  return {
    protein,
    resolvedVia,
    isLoading,
    error,
    reload,
  };
}
