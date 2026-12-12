"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchConstructById } from "@/features/constructs/api/construct-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { Construct } from "@/types/api";

export interface UseConstructResult {
  construct: Construct | null;
  isLoading: boolean;
  error: ApiClientError | null;
  fetchById: (id: string) => Promise<Construct | null>;
  clear: () => void;
}

export function useConstruct(initialConstructId?: string | null): UseConstructResult {
  const [construct, setConstruct] = useState<Construct | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(initialConstructId));
  const [error, setError] = useState<ApiClientError | null>(null);

  const fetchById = useCallback(async (id: string, signal?: AbortSignal) => {
    const trimmed = id.trim();
    if (!trimmed) {
      setConstruct(null);
      setError(null);
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      const record = await fetchConstructById(trimmed, signal);
      if (!signal?.aborted) {
        setConstruct(record);
      }
      return record;
    } catch (err) {
      if (signal?.aborted) return null;
      const normalized = normalizeUnknownApiError(err);
      if (normalized.code !== "REQUEST_ABORTED") {
        setConstruct(null);
        setError(normalized);
      }
      return null;
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!initialConstructId) return;
    const controller = new AbortController();
    void fetchById(initialConstructId, controller.signal);
    return () => controller.abort();
  }, [initialConstructId, fetchById]);

  const clear = useCallback(() => {
    setConstruct(null);
    setError(null);
  }, []);

  return {
    construct,
    isLoading,
    error,
    fetchById: (id: string) => fetchById(id),
    clear,
  };
}
