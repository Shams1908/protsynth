"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw, Search } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useConstruct } from "@/features/constructs/hooks/useConstruct";
import {
  ProteinViewer,
  type CoordinatesLoader,
  type ViewerProteinMetadata,
} from "@/features/structure-viewer/ProteinViewer";
import { fetchStructureCoordinates } from "@/features/structures/api/structure-api";
import { useStructure } from "@/features/structures/hooks/useStructure";
import { useStructures } from "@/features/structures/hooks/useStructures";
import { useProteins } from "@/features/proteins/hooks/useProteins";
import { useClientQueryParam } from "@/lib/use-client-query-param";

export default function StructuresPage() {
  const [structureIdInput, setStructureIdInput] = useState("");
  const [constructIdInput, setConstructIdInput] = useState("");

  const {
    structure,
    isLoading: isStructureLoading,
    error: structureError,
    fetchById: fetchStructure,
  } = useStructure();

  const {
    construct,
    isLoading: isConstructLoading,
    error: constructError,
    fetchById: fetchConstruct,
  } = useConstruct();

  const handleStructureSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!structureIdInput.trim()) return;
    void fetchStructure(structureIdInput.trim());
  };

  const handleConstructSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!constructIdInput.trim()) return;
    void fetchConstruct(constructIdInput.trim());
  };

  // ---------------------------------------------------------------------------
  // Persisted structure registry (protein -> structures -> coordinates)
  // ---------------------------------------------------------------------------
  const initialProteinId = useClientQueryParam("protein_id");
  const {
    proteins,
    isLoading: isProteinsLoading,
    error: proteinsError,
    refresh: refreshProteins,
  } = useProteins({ limit: 100, offset: 0 });

  const [selectedProteinId, setSelectedProteinId] = useState("");

  useEffect(() => {
    if (initialProteinId) setSelectedProteinId(initialProteinId);
  }, [initialProteinId]);

  useEffect(() => {
    if (!selectedProteinId && proteins.length > 0) {
      setSelectedProteinId(proteins[0]!.id);
    }
  }, [proteins, selectedProteinId]);

  const selectedProtein =
    proteins.find((protein) => protein.id === selectedProteinId) ?? null;

  const {
    structures,
    isLoading: isStructuresLoading,
    error: structuresError,
    reload: reloadStructures,
  } = useStructures(selectedProteinId || null, 100, 0);

  const [selectedStructureId, setSelectedStructureId] = useState("");

  const activeStructure =
    structures.find((candidate) => candidate.id === selectedStructureId) ??
    structures[0] ??
    null;

  const viewerMetadata = useMemo<ViewerProteinMetadata | null>(() => {
    if (!selectedProtein || !activeStructure || !activeStructure.pdb_id) return null;
    return {
      id: activeStructure.id,
      pdbId: activeStructure.pdb_id,
      name: selectedProtein.name,
      shortName: activeStructure.pdb_id,
      organism: selectedProtein.organism ?? "Organism not provided",
      experimentalMethod:
        activeStructure.experimental_method ?? activeStructure.structure_type,
      resolutionAngstrom: activeStructure.resolution,
      structureType: activeStructure.structure_type,
      functionSummary:
        `Persisted ${activeStructure.structure_type} structure ${activeStructure.pdb_id} ` +
        `for ${selectedProtein.name}.`,
      chains: [],
    };
  }, [selectedProtein, activeStructure]);

  const loadCoordinates = useCallback<CoordinatesLoader>(async () => {
    if (!activeStructure) {
      throw new Error("No structure is selected.");
    }
    const coordinates = await fetchStructureCoordinates(activeStructure.id);
    return {
      pdbText: coordinates.coordinates,
      sourceLabel: `${coordinates.source} via ProtSynth API • ${coordinates.pdb_id}`,
    };
  }, [activeStructure]);

  return (
    <div className="space-y-6 pb-16">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          GET /api/v1/structures/&#123;id&#125; • GET /api/v1/constructs/&#123;id&#125;
        </span>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
          3D Structure & Construct Laboratory
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Inspect persisted structure and construct metadata from FastAPI while keeping the Mol* WebGL boundary decoupled from API fetching.
        </p>
      </header>

      {/* Metadata Lookup Panels */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Structure Metadata Inspector"
          subtitle="GET /api/v1/structures/{structure_id}"
        >
          <form onSubmit={handleStructureSubmit} className="flex gap-2">
            <input
              type="text"
              value={structureIdInput}
              onChange={(e) => setStructureIdInput(e.target.value)}
              placeholder="Enter Structure UUID..."
              aria-label="Structure UUID"
              className="h-9 flex-1 rounded border border-[#282B31] bg-[#0B0B0B] px-3 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isStructureLoading || !structureIdInput.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Fetch Structure</span>
            </button>
          </form>

          <div className="mt-4">
            {isStructureLoading && <LoadingSkeleton rows={2} />}
            {structureError && (
              <ErrorState
                title={`Structure Fetch Error (${structureError.code})`}
                message={structureError.message}
              />
            )}
            {!isStructureLoading && !structureError && structure && (
              <div className="space-y-3 rounded border border-[#232730] bg-[#0B0B0B] p-3.5 font-mono text-xs">
                <div className="flex items-center justify-between border-b border-[#1C1F26] pb-2">
                  <span className="font-semibold text-[#DFFF00]">
                    {structure.pdb_id ? `PDB ${structure.pdb_id}` : "No PDB ID"}
                  </span>
                  <span className="uppercase text-[#00E5FF]">
                    structure_type: {structure.structure_type}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
                  <div>
                    <dt className="text-zinc-500">Method</dt>
                    <dd>{structure.experimental_method ?? "Unavailable"}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Resolution</dt>
                    <dd>
                      {structure.resolution !== null
                        ? `${structure.resolution} Å`
                        : "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Chain ID</dt>
                    <dd>{structure.chain_id ?? "Unavailable"}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Source</dt>
                    <dd>{structure.source}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-3 border-t border-[#1C1F26] pt-2">
                  <Link
                    href={`/protein/${encodeURIComponent(structure.protein_id)}`}
                    className="inline-flex items-center gap-1 text-[#DFFF00] hover:underline"
                  >
                    <span>Open Protein ({structure.protein_id.slice(0, 8)}…)</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                  {structure.construct_id && (
                    <button
                      type="button"
                      onClick={() => {
                        setConstructIdInput(structure.construct_id!);
                        void fetchConstruct(structure.construct_id!);
                      }}
                      className="text-[#00E5FF] hover:underline"
                    >
                      Load Linked Construct →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </Card>

        <Card
          title="Construct Metadata Inspector"
          subtitle="GET /api/v1/constructs/{construct_id}"
        >
          <form onSubmit={handleConstructSubmit} className="flex gap-2">
            <input
              type="text"
              value={constructIdInput}
              onChange={(e) => setConstructIdInput(e.target.value)}
              placeholder="Enter Construct UUID..."
              aria-label="Construct UUID"
              className="h-9 flex-1 rounded border border-[#282B31] bg-[#0B0B0B] px-3 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#00E5FF]/65 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isConstructLoading || !constructIdInput.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-[#00E5FF] bg-[#00E5FF] px-3.5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#4DF0FF] disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Fetch Construct</span>
            </button>
          </form>

          <div className="mt-4">
            {isConstructLoading && <LoadingSkeleton rows={2} />}
            {constructError && (
              <ErrorState
                title={`Construct Fetch Error (${constructError.code})`}
                message={constructError.message}
              />
            )}
            {!isConstructLoading && !constructError && construct && (
              <div className="space-y-3 rounded border border-[#232730] bg-[#0B0B0B] p-3.5 font-mono text-xs">
                <div className="flex items-center justify-between border-b border-[#1C1F26] pb-2">
                  <span className="font-semibold text-white">
                    {construct.construct_name}
                  </span>
                  <span className="text-[#00E5FF]">
                    Residues {construct.start_residue ?? "?"}–{construct.end_residue ?? "?"}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
                  <div>
                    <dt className="text-zinc-500">Expression Host</dt>
                    <dd>{construct.expression_host ?? "Unavailable"}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Outcome</dt>
                    <dd>{construct.reported_outcome ?? "Unavailable"}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Mutations</dt>
                    <dd>
                      {construct.mutations.length > 0
                        ? construct.mutations.join(", ")
                        : "None"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Tags</dt>
                    <dd>{construct.tags.length > 0 ? construct.tags.join(", ") : "None"}</dd>
                  </div>
                </dl>
                <div className="border-t border-[#1C1F26] pt-2">
                  <Link
                    href={`/protein/${encodeURIComponent(construct.protein_id)}`}
                    className="inline-flex items-center gap-1 text-[#DFFF00] hover:underline"
                  >
                    <span>Open Parent Protein ({construct.protein_id.slice(0, 8)}…)</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Persisted Structure Registry + Backend-Mediated 3D Viewport */}
      <Card
        title="Persisted Structure Registry"
        subtitle="GET /api/v1/proteins • GET /api/v1/structures?protein_id="
        badge="LIVE API"
      >
        {isProteinsLoading && <LoadingSkeleton rows={2} />}

        {!isProteinsLoading && proteinsError && (
          <div className="space-y-3">
            <ErrorState
              title={`Unable to Load Proteins (${proteinsError.code})`}
              message={proteinsError.message}
            />
            <button
              type="button"
              onClick={() => void refreshProteins()}
              className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {!isProteinsLoading && !proteinsError && proteins.length === 0 && (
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

        {!isProteinsLoading && !proteinsError && proteins.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <label className="flex flex-1 flex-col gap-1 text-xs text-zinc-400">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Entity (protein)
                </span>
                <select
                  aria-label="Select protein"
                  value={selectedProteinId}
                  onChange={(event) => setSelectedProteinId(event.target.value)}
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

            {isStructuresLoading && <LoadingSkeleton rows={3} />}

            {!isStructuresLoading && structuresError && (
              <div className="space-y-3">
                <ErrorState
                  title={`Unable to Load Structures (${structuresError.code})`}
                  message={structuresError.message}
                />
                <button
                  type="button"
                  onClick={() => void reloadStructures()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              </div>
            )}

            {!isStructuresLoading && !structuresError && structures.length === 0 && (
              <EmptyState
                badge="No Structures"
                title="No persisted structures for this protein"
                description="This protein has no structures recorded in ProtSynth yet. Structures are populated by the scientific ingestion pipeline, not fabricated here."
              />
            )}

            {!isStructuresLoading && !structuresError && structures.length > 0 && (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_1fr]">
                <section className="space-y-2" aria-label="Persisted structures">
                  <h2 className="text-sm font-semibold tracking-wide text-white">
                    Structures
                    <span className="ml-2 rounded border border-[#DFFF00]/30 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#DFFF00]">
                      PERSISTED
                    </span>
                  </h2>
                  <ul className="space-y-2">
                    {structures.map((candidate) => {
                      const active = candidate.id === activeStructure?.id;
                      return (
                        <li key={candidate.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedStructureId(candidate.id)}
                            aria-pressed={active}
                            className={`w-full rounded border px-3.5 py-3 text-left transition-colors ${
                              active
                                ? "border-[#DFFF00]/55 bg-[#DFFF00]/10"
                                : "border-[#24262B] bg-[#101010] hover:border-[#2C3038]"
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#DFFF00]">
                                {candidate.pdb_id ?? "No PDB id"}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                                  candidate.structure_type === "experimental"
                                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                    : candidate.structure_type === "predicted"
                                      ? "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]"
                                      : "border-[#2A2D34] bg-[#15171B] text-zinc-400"
                                }`}
                              >
                                {candidate.structure_type}
                              </span>
                            </div>
                            <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
                              {candidate.experimental_method ?? "Method not provided"}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                              {candidate.resolution != null
                                ? `${candidate.resolution} Å`
                                : "Resolution n/a"}
                              {" • "}
                              Source: {candidate.source}
                              {candidate.chain_id ? ` • Chain ${candidate.chain_id}` : ""}
                            </p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                <section className="space-y-2" aria-label="Structure viewer">
                  {activeStructure && activeStructure.pdb_id && viewerMetadata ? (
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
                        {activeStructure
                          ? "No coordinates available"
                          : "Select a structure to visualize"}
                      </p>
                      <p className="mt-1 max-w-md text-xs text-zinc-400">
                        {activeStructure
                          ? "This persisted structure has no external PDB identifier, so coordinates cannot be retrieved."
                          : "Choose a persisted structure from the list to load its coordinates through the ProtSynth API."}
                      </p>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
