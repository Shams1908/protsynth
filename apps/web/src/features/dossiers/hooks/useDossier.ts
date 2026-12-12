"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchDossierById } from "@/features/dossiers/api/dossier-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type { DossierDetail } from "@/types/api";

export interface UseDossierResult {
  dossier: DossierDetail | null;
  isLoading: boolean;
  error: ApiClientError | null;
  reload: () => Promise<void>;
}

export function useDossier(dossierId: string | null | undefined): UseDossierResult {
  const [dossier, setDossier] = useState<DossierDetail | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(dossierId));
  const [error, setError] = useState<ApiClientError | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!dossierId || !dossierId.trim()) {
        setDossier(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const res = await fetchDossierById(dossierId.trim(), signal);
        if (!signal?.aborted) {
          setDossier(res);
        }
      } catch (err) {
        if (signal?.aborted) return;
        const normalized = normalizeUnknownApiError(err);
        if (normalized.code !== "REQUEST_ABORTED") {
          setDossier(null);
          setError(normalized);
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [dossierId]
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
    dossier,
    isLoading,
    error,
    reload,
  };
}
