"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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
 * Requests are abortable and sequence-guarded so switching proteins or triggering
 * overlapping manual reloads can never overwrite a newer selection with stale rows.
 */
export function useStructures(
  proteinId: string | null | undefined,
  limit = 100,
  offset = 0
): UseStructuresResult {
  const [data, setData] = useState<PaginatedResponse<Structure> | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(proteinId));
  const [error, setError] = useState<ApiClientError | null>(null);
  const requestSeqRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const lastProteinIdRef = useRef<string | null | undefined>(proteinId);

  const load = useCallback(
    async (externalSignal?: AbortSignal) => {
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
      const proteinChanged = lastProteinIdRef.current !== proteinId;
      lastProteinIdRef.current = proteinId;

      if (!proteinId) {
        setData(null);
        setError(null);
        setIsLoading(false);
        return;
      }

      if (proteinChanged) {
        setData(null);
      }
      setIsLoading(true);
      setError(null);

      try {
        const res = await fetchStructuresList(proteinId, limit, offset, controller.signal);
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setData(res);
        }
      } catch (err) {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        const normalized = normalizeUnknownApiError(err);
        if (normalized.code !== "REQUEST_ABORTED") {
          setData(null);
          setError(normalized);
        }
      } finally {
        externalSignal?.removeEventListener("abort", onExternalAbort);
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [proteinId, limit, offset]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => {
      controller.abort();
      activeControllerRef.current?.abort();
    };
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
