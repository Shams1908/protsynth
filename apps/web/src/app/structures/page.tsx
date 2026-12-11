"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import {
  ProteinViewer,
  type CoordinatesLoader,
  type ViewerProteinMetadata,
} from "@/features/structure-viewer/ProteinViewer";
import { useClientQueryParam } from "@/lib/use-client-query-param";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Protein, Structure } from "@/types/api";

/**
 * 3D Structure Laboratory (`/structures`).
 *
 * Lists persisted structures for a persisted protein and renders coordinates
 * retrieved through the ProtSynth API (`GET /structures/{id}/coordinates`).
 * There is no direct browser fetch to RCSB and no synthetic fallback for real
 * structures; unavailable coordinates surface an explicit error + retry.
 */
export default function StructuresPage() {
  const initialProteinId = useClientQueryParam("protein_id");

  const [proteins, setProteins] = useState<Protein[]>([]);
  const [proteinsLoading, setProteinsLoading] = useState(true);
  const [proteinsError, setProteinsError] = useState<string | null>(null);
  const [proteinsReloadToken, setProteinsReloadToken] = useState(0);
  const [selectedProteinId, setSelectedProteinId] = useState<string>("");

  const [structures, setStructures] = useState<Structure[]>([]);
  const [structuresLoading, setStructuresLoading] = useState(false);
  const [structuresError, setStructuresError] = useState<string | null>(null);
  const [structuresReloadToken, setStructuresReloadToken] = useState(0);
  const [selectedStructureId, setSelectedStructureId] = useState<string>("");

  // Load persisted proteins for the selector.
  useEffect(() => {
    let cancelled = false;
    setProteinsLoading(true);
    setProteinsError(null);
    apiClient
      .listProteins(100, 0)
      .then((response) => {
        if (!cancelled) setProteins(response.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setProteins([]);
          setProteinsError(
            err instanceof ApiClientError ? err.message : "Unable to load persisted proteins."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setProteinsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [proteinsReloadToken]);

  // Apply a protein id supplied via query string.
  useEffect(() => {
    if (initialProteinId) setSelectedProteinId(initialProteinId);
  }, [initialProteinId]);

  // Default to the first persisted protein when none is selected.
  useEffect(() => {
    if (selectedProteinId) return;
    if (proteins.length > 0) setSelectedProteinId(proteins[0]!.id);
  }, [proteins, selectedProteinId]);

  // Load persisted structures for the selected protein.
  useEffect(() => {
    setSelectedStructureId("");
    if (!selectedProteinId) {
      setStructures([]);
      return;
    }

    let cancelled = false;
    setStructuresLoading(true);
    setStructuresError(null);

    apiClient
      .listStructures(selectedProteinId, 100, 0)
      .then((response) => {
        if (cancelled) return;
        setStructures(response.items);
        if (response.items.length > 0) {
          setSelectedStructureId(response.items[0]!.id);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStructures([]);
        setStructuresError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to reach the ProtSynth API. Check that the backend is running."
        );
      })
      .finally(() => {
        if (!cancelled) setStructuresLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProteinId, structuresReloadToken]);

  const selectedProtein = proteins.find((protein) => protein.id === selectedProteinId) ?? null;
  const selectedStructure =
    structures.find((structure) => structure.id === selectedStructureId) ?? null;

  const viewerMetadata = useMemo<ViewerProteinMetadata | null>(() => {
    if (!selectedProtein || !selectedStructure || !selectedStructure.pdb_id) return null;
    return {
      id: selectedStructure.id,
      pdbId: selectedStructure.pdb_id,
      name: selectedProtein.name,
      shortName: selectedStructure.pdb_id,
      organism: selectedProtein.organism ?? "Organism not provided",
      experimentalMethod: selectedStructure.experimental_method ?? selectedStructure.structure_type,
      resolutionAngstrom: selectedStructure.resolution,
      structureType: selectedStructure.structure_type,
      functionSummary:
        `Persisted ${selectedStructure.structure_type} structure ${selectedStructure.pdb_id} ` +
        `for ${selectedProtein.name}.`,
      chains: [],
    };
  }, [selectedProtein, selectedStructure]);

  const loadCoordinates = useCallback<CoordinatesLoader>(async () => {
    if (!selectedStructure) {
      throw new Error("No structure is selected.");
    }
    const coordinates = await apiClient.getStructureCoordinates(selectedStructure.id);
    return {
      pdbText: coordinates.coordinates,
      sourceLabel: `${coordinates.source} via ProtSynth API • ${coordinates.pdb_id}`,
    };
  }, [selectedStructure]);

  const handleSelectProtein = (proteinId: string) => {
    setSelectedProteinId(proteinId);
  };

  return (
    <div className="space-y-6 pb-12">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Structure Laboratory • Backend-Mediated
        </span>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">3D Structure Laboratory</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Persisted structures are prioritized as experimental vs. predicted. Coordinates are retrieved
          through the ProtSynth API and the isolated RCSB integration — never fetched directly by the
          browser and never synthesised when unavailable.
        </p>
      </header>

      {proteinsError && (
        <div className="space-y-3">
          <ErrorState title="Unable to load proteins" message={proteinsError} />
          <button
            type="button"
            onClick={() => setProteinsReloadToken((token) => token + 1)}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!proteinsError && proteinsLoading && <LoadingSkeleton rows={2} />}

      {!proteinsError && !proteinsLoading && proteins.length === 0 && (
        <div className="space-y-4">
          <EmptyState
            badge="No Persisted Proteins"
            title="Ingest a protein before exploring structures"
            description="Structures are associated with persisted proteins. Search for a UniProt accession in Explore and ingest it to begin."
          />
          <div className="flex justify-center">
            <Link
              href="/explore"
              className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
            >
              Go to Explore
            </Link>
          </div>
        </div>
      )}

      {!proteinsError && !proteinsLoading && proteins.length > 0 && (
        <div className="rounded border border-[#24262B] bg-[#101010]/90 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="flex flex-1 flex-col gap-1 text-xs text-zinc-400">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                Entity (protein)
              </span>
              <select
                aria-label="Select protein"
                value={selectedProteinId}
                onChange={(event) => handleSelectProtein(event.target.value)}
                className="h-10 w-full rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none"
              >
                {selectedProteinId && !selectedProtein && (
                  <option value={selectedProteinId}>Protein {selectedProteinId}</option>
                )}
                {proteins.map((protein) => (
                  <option key={protein.id} value={protein.id}>
                    {protein.accession} — {protein.name}
                  </option>
                ))}
              </select>
            </label>
            {selectedProtein && (
              <Link
                href={`/protein/${encodeURIComponent(selectedProtein.id)}`}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-[11px] text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
              >
                Open protein record
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      )}

      {structuresError && (
        <div className="space-y-3">
          <ErrorState title="Unable to load structures" message={structuresError} />
          <button
            type="button"
            onClick={() => setStructuresReloadToken((token) => token + 1)}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!structuresError && structuresLoading && <LoadingSkeleton rows={3} />}

      {!structuresError && !structuresLoading && selectedProteinId && structures.length === 0 && (
        <EmptyState
          badge="No Structures"
          title="No persisted structures for this protein"
          description="This protein has no structures recorded in ProtSynth yet. Structures are populated by the scientific ingestion pipeline, not fabricated here."
        />
      )}

      {!structuresError && !structuresLoading && structures.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_1fr]">
          <section className="space-y-2" aria-label="Persisted structures">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Structures
              <span className="ml-2 rounded border border-[#DFFF00]/30 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#DFFF00]">
                PERSISTED
              </span>
            </h2>
            <ul className="space-y-2">
              {structures.map((structure) => {
                const active = structure.id === selectedStructureId;
                return (
                  <li key={structure.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedStructureId(structure.id)}
                      aria-pressed={active}
                      className={`w-full rounded border px-3.5 py-3 text-left transition-colors ${
                        active
                          ? "border-[#DFFF00]/55 bg-[#DFFF00]/10"
                          : "border-[#24262B] bg-[#101010] hover:border-[#2C3038]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#DFFF00]">
                          {structure.pdb_id ?? "No PDB id"}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                            structure.structure_type === "experimental"
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : structure.structure_type === "predicted"
                                ? "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]"
                                : "border-[#2A2D34] bg-[#15171B] text-zinc-400"
                          }`}
                        >
                          {structure.structure_type}
                        </span>
                      </div>
                      <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
                        {structure.experimental_method ?? "Method not provided"}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        {structure.resolution != null ? `${structure.resolution} Å` : "Resolution n/a"}
                        {" • "}
                        Source: {structure.source}
                        {structure.chain_id ? ` • Chain ${structure.chain_id}` : ""}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-2" aria-label="Structure viewer">
            {selectedStructure && selectedStructure.pdb_id && viewerMetadata ? (
              <div className="h-[540px] w-full overflow-hidden rounded border border-[#24262B] bg-[#050505]">
                <ProteinViewer
                  protein={viewerMetadata}
                  loadCoordinates={loadCoordinates}
                  navigateOnModelClick={false}
                />
              </div>
            ) : (
              <div className="flex h-[540px] w-full flex-col items-center justify-center rounded border border-dashed border-[#2A2D35] bg-[#101010] px-6 text-center">
                <p className="text-sm font-semibold text-zinc-200">
                  {selectedStructure
                    ? "No coordinates available"
                    : "Select a structure to visualize"}
                </p>
                <p className="mt-1 max-w-md text-xs text-zinc-400">
                  {selectedStructure
                    ? "This persisted structure has no external PDB identifier, so coordinates cannot be retrieved."
                    : "Choose a persisted structure from the list to load its coordinates through the ProtSynth API."}
                </p>
              </div>
            )}

            {selectedStructure && (
              <dl className="grid grid-cols-1 gap-2 rounded border border-[#24262B] bg-[#101010] p-3 font-mono text-[10px] text-zinc-500 sm:grid-cols-2">
                <div>
                  <dt className="uppercase tracking-wider text-zinc-600">Structure UUID</dt>
                  <dd className="break-all text-zinc-300">{selectedStructure.id}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wider text-zinc-600">Protein UUID</dt>
                  <dd className="break-all text-zinc-300">{selectedStructure.protein_id}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wider text-zinc-600">PDB Identifier</dt>
                  <dd className="text-zinc-300">{selectedStructure.pdb_id ?? "—"}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wider text-zinc-600">Sequence Coverage</dt>
                  <dd className="text-zinc-300">
                    {selectedStructure.sequence_coverage != null
                      ? selectedStructure.sequence_coverage.toFixed(3)
                      : "—"}
                  </dd>
                </div>
              </dl>
            )}
          </section>
        </div>
      )}
    </div>
  );
}