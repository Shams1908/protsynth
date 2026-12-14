"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchEvidenceById } from "@/features/evidence/api/evidence-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { EvidenceDetail } from "@/types/api";

export interface FetchEvidenceOptions {
  signal?: AbortSignal;
  preserveExisting?: boolean;
}

export interface UseEvidenceResult {
  evidence: EvidenceDetail | null;
  isLoading: boolean;
  error: ApiClientError | null;
  fetchById: (id: string, options?: FetchEvidenceOptions) => Promise<EvidenceDetail | null>;
  setEvidence: (record: EvidenceDetail | null) => void;
  clear: () => void;
}

export function useEvidence(initialEvidenceId?: string | null): UseEvidenceResult {
  const [evidence, setEvidence] = useState<EvidenceDetail | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(initialEvidenceId));
  const [error, setError] = useState<ApiClientError | null>(null);
  const requestSeq = useRef(0);

  const fetchById = useCallback(async (id: string, options?: FetchEvidenceOptions) => {
    const signal = options?.signal;
    const preserveExisting = options?.preserveExisting ?? false;
    const trimmed = id.trim();
    if (!trimmed) {
      if (!preserveExisting) {
        setEvidence(null);
      }
      setError(null);
      return null;
    }

    const seq = (requestSeq.current += 1);
    setIsLoading(true);
    if (!preserveExisting) {
      setError(null);
    }

    try {
      const record = await fetchEvidenceById(trimmed, signal);
      if (!signal?.aborted && seq === requestSeq.current) {
        setEvidence(record);
        setError(null);
      }
      return record;
    } catch (err) {
      if (signal?.aborted || seq !== requestSeq.current) return null;
      const normalized = normalizeUnknownApiError(err);
      if (normalized.code !== "REQUEST_ABORTED") {
        if (preserveExisting) {
          throw normalized;
        }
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
    void fetchById(initialEvidenceId, { signal: controller.signal });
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
    fetchById,
    setEvidence,
    clear,
  };
}
