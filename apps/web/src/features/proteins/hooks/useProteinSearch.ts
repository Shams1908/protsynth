"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  ingestProteinByAccession,
  searchProteinsApi,
  validateProteinAccession,
} from "@/features/proteins/api/protein-api";
import { ApiClientError, normalizeUnknownApiError } from "@/lib/api/errors";
import type {
  ExternalProteinCandidate,
  Protein,
  ProteinIngestResponse,
  ProteinSearchRequest,
} from "@/types/api";

export interface UseProteinSearchResult {
  internalMatches: Protein[];
  externalCandidates: ExternalProteinCandidate[];
  totalInternal: number;
  lastQuery: string | null;
  isSearching: boolean;
  searchError: ApiClientError | null;
  executeSearch: (request: ProteinSearchRequest) => Promise<void>;
  clearSearch: () => void;
}

export function useProteinSearch(): UseProteinSearchResult {
  const [internalMatches, setInternalMatches] = useState<Protein[]>([]);
  const [externalCandidates, setExternalCandidates] = useState<ExternalProteinCandidate[]>([]);
  const [totalInternal, setTotalInternal] = useState<number>(0);
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<ApiClientError | null>(null);

  // Monotonic request sequence + active controller prevent an older, slower
  // request from overwriting the results of a newer query (search race).
  const requestSeq = useRef(0);
  const activeController = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      requestSeq.current += 1;
      activeController.current?.abort();
    },
    []
  );

  const executeSearch = useCallback(async (request: ProteinSearchRequest) => {
    const trimmed = request.query.trim();
    if (!trimmed) return;

    const seq = (requestSeq.current += 1);
    activeController.current?.abort();
    const controller = new AbortController();
    activeController.current = controller;

    setIsSearching(true);
    setSearchError(null);
    setLastQuery(trimmed);

    try {
      const response = await searchProteinsApi(
        {
          ...request,
          query: trimmed,
        },
        controller.signal
      );
      if (seq !== requestSeq.current) return;
      setInternalMatches(response.items ?? []);
      setTotalInternal(response.total ?? response.items?.length ?? 0);
      setExternalCandidates(
        Array.isArray(response.external_candidates) ? response.external_candidates : []
      );
    } catch (err) {
      if (seq !== requestSeq.current) return;
      const normalized = normalizeUnknownApiError(err);
      if (normalized.code === "REQUEST_ABORTED") return;
      setSearchError(normalized);
      setInternalMatches([]);
      setExternalCandidates([]);
      setTotalInternal(0);
    } finally {
      if (seq === requestSeq.current) {
        setIsSearching(false);
      }
    }
  }, []);

  const clearSearch = useCallback(() => {
    requestSeq.current += 1;
    activeController.current?.abort();
    activeController.current = null;
    setInternalMatches([]);
    setExternalCandidates([]);
    setTotalInternal(0);
    setLastQuery(null);
    setSearchError(null);
    setIsSearching(false);
  }, []);

  return {
    internalMatches,
    externalCandidates,
    totalInternal,
    lastQuery,
    isSearching,
    searchError,
    executeSearch,
    clearSearch,
  };
}

export interface UseProteinIngestionResult {
  isIngesting: boolean;
  validationError: string | null;
  ingestError: ApiClientError | null;
  lastResult: ProteinIngestResponse | null;
  ingest: (accession: string) => Promise<ProteinIngestResponse | null>;
  resetIngestion: () => void;
}

export function useProteinIngestion(): UseProteinIngestionResult {
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<ApiClientError | null>(null);
  const [lastResult, setLastResult] = useState<ProteinIngestResponse | null>(null);

  const ingest = useCallback(
    async (accession: string): Promise<ProteinIngestResponse | null> => {
      const invalidMsg = validateProteinAccession(accession);
      if (invalidMsg) {
        setValidationError(invalidMsg);
        setIngestError(null);
        return null;
      }

      setValidationError(null);
      setIngestError(null);
      setIsIngesting(true);

      try {
        const result = await ingestProteinByAccession({ accession: accession.trim() });
        setLastResult(result);
        return result;
      } catch (err) {
        setIngestError(normalizeUnknownApiError(err));
        return null;
      } finally {
        setIsIngesting(false);
      }
    },
    []
  );

  const resetIngestion = useCallback(() => {
    setValidationError(null);
    setIngestError(null);
    setLastResult(null);
  }, []);

  return {
    isIngesting,
    validationError,
    ingestError,
    lastResult,
    ingest,
    resetIngestion,
  };
}
