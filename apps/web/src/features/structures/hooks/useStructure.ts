"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchStructureById } from "@/features/structures/api/structure-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { Structure } from "@/types/api";

export interface UseStructureResult {
  structure: Structure | null;
  isLoading: boolean;
  error: ApiClientError | null;
  fetchById: (id: string) => Promise<Structure | null>;
  clear: () => void;
}

export function useStructure(initialStructureId?: string | null): UseStructureResult {
  const [structure, setStructure] = useState<Structure | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(initialStructureId));
  const [error, setError] = useState<ApiClientError | null>(null);
  const requestSeq = useRef(0);

  const fetchById = useCallback(async (id: string, signal?: AbortSignal) => {
    const trimmed = id.trim();
    if (!trimmed) {
      setStructure(null);
      setError(null);
      return null;
    }

    const seq = (requestSeq.current += 1);
    setIsLoading(true);
    setError(null);

    try {
      const record = await fetchStructureById(trimmed, signal);
      if (!signal?.aborted && seq === requestSeq.current) {
        setStructure(record);
      }
      return record;
    } catch (err) {
      if (signal?.aborted || seq !== requestSeq.current) return null;
      const normalized = normalizeUnknownApiError(err);
      if (normalized.code !== "REQUEST_ABORTED") {
        setStructure(null);
        setError(normalized);
      }
      return null;
    } finally {
      if (!signal?.aborted && seq === requestSeq.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!initialStructureId) return;
    const controller = new AbortController();
    void fetchById(initialStructureId, controller.signal);
    return () => controller.abort();
  }, [initialStructureId, fetchById]);

  const clear = useCallback(() => {
    setStructure(null);
    setError(null);
  }, []);

  return {
    structure,
    isLoading,
    error,
    fetchById: (id: string) => fetchById(id),
    clear,
  };
}
