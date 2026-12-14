"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchEvidenceList } from "@/features/evidence/api/evidence-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type {
  ClaimCategory,
  Evidence,
  EvidenceEntityType,
  EvidenceListParams,
  PaginatedResponse,
  VerificationStatus,
} from "@/types/api";

export interface UseEvidenceListResult {
  items: Evidence[];
  total: number;
  isLoading: boolean;
  error: ApiClientError | null;
  reload: () => Promise<void>;
}

export interface EvidenceListFilters {
  claimCategory?: ClaimCategory | null;
  verificationStatus?: VerificationStatus | null;
}

/**
 * List claim-level evidence for a persisted entity (`GET /api/v1/evidence`).
 *
 * Only protein-backed entities are currently exposed by the explorer, so the
 * entity type is fixed to `protein`. Requests are abortable so switching the
 * selected protein or filters cannot leak a stale result into the newer view.
 */
export function useEvidenceList(
  entityId: string | null | undefined,
  limit = 20,
  offset = 0,
  entityType: EvidenceEntityType = "protein",
  filters?: EvidenceListFilters
): UseEvidenceListResult {
  const claimCategory = filters?.claimCategory ?? null;
  const verificationStatus = filters?.verificationStatus ?? null;
  const [data, setData] = useState<PaginatedResponse<Evidence> | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(entityId));
  const [error, setError] = useState<ApiClientError | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!entityId) {
        setData(null);
        setError(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const params: EvidenceListParams = {
          entity_type: entityType,
          entity_id: entityId,
          limit,
          offset,
        };
        if (claimCategory) params.claim_category = claimCategory;
        if (verificationStatus) params.verification_status = verificationStatus;

        const res = await fetchEvidenceList(params, signal);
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
    [entityId, entityType, limit, offset, claimCategory, verificationStatus]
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
    items: data?.items ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    reload,
  };
}
