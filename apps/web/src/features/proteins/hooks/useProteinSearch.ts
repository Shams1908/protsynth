"use client";

import { useCallback, useState } from "react";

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

  const executeSearch = useCallback(async (request: ProteinSearchRequest) => {
    const trimmed = request.query.trim();
    if (!trimmed) return;

    setIsSearching(true);
    setSearchError(null);
    setLastQuery(trimmed);

    try {
      const response = await searchProteinsApi({
        ...request,
        query: trimmed,
      });
      setInternalMatches(response.items ?? []);
      setTotalInternal(response.total ?? response.items?.length ?? 0);
      setExternalCandidates(
        Array.isArray(response.external_candidates) ? response.external_candidates : []
      );
    } catch (err) {
      const normalized = normalizeUnknownApiError(err);
      setSearchError(normalized);
      setInternalMatches([]);
      setExternalCandidates([]);
      setTotalInternal(0);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const clearSearch = useCallback(() => {
    setInternalMatches([]);
    setExternalCandidates([]);
    setTotalInternal(0);
    setLastQuery(null);
    setSearchError(null);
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
