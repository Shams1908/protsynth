"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchEvidenceById } from "@/features/evidence/api/evidence-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { Evidence } from "@/types/api";

export interface UseEvidenceResult {
  evidence: Evidence | null;
  isLoading: boolean;
  error: ApiClientError | null;
  fetchById: (id: string) => Promise<Evidence | null>;
  clear: () => void;
}

export function useEvidence(initialEvidenceId?: string | null): UseEvidenceResult {
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(initialEvidenceId));
  const [error, setError] = useState<ApiClientError | null>(null);
  const requestSeq = useRef(0);

  const fetchById = useCallback(async (id: string, signal?: AbortSignal) => {
    const trimmed = id.trim();
    if (!trimmed) {
      setEvidence(null);
      setError(null);
      return null;
    }

    const seq = (requestSeq.current += 1);
    setIsLoading(true);
    setError(null);

    try {
      const record = await fetchEvidenceById(trimmed, signal);
      if (!signal?.aborted && seq === requestSeq.current) {
        setEvidence(record);
      }
      return record;
    } catch (err) {
      if (signal?.aborted || seq !== requestSeq.current) return null;
      const normalized = normalizeUnknownApiError(err);
      if (normalized.code !== "REQUEST_ABORTED") {
        setEvidence(null);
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
    if (!initialEvidenceId) return;
    const controller = new AbortController();
    void fetchById(initialEvidenceId, controller.signal);
    return () => controller.abort();
  }, [initialEvidenceId, fetchById]);

  const clear = useCallback(() => {
    setEvidence(null);
    setError(null);
  }, []);

  return {
    evidence,
    isLoading,
    error,
    fetchById: (id: string) => fetchById(id),
    clear,
  };
}
