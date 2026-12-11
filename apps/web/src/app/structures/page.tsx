"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useConstruct } from "@/features/constructs/hooks/useConstruct";
import { MolstarViewport } from "@/features/structure-viewer/MolstarViewport";
import { useStructure } from "@/features/structures/hooks/useStructure";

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

      {/* Isolated Mol* 3D Viewport */}
      <Card
        title="Mol* Interactive 3D Viewport"
        subtitle={
          structure
            ? `Rendering loaded structure (${structure.pdb_id ?? structure.id})`
            : "Showing Demo Showcase 4HHB until a persisted Structure UUID with coordinates is fetched above"
        }
        badge={structure ? "LIVE METADATA" : "DEMO 4HHB"}
      >
        {structure && !structure.pdb_id && !structure.structure_url && (
          <div className="mb-3 rounded border border-amber-500/35 bg-amber-950/30 px-3.5 py-2 text-xs text-amber-200">
            Persisted structure <code className="font-mono">{structure.id}</code> has neither a{" "}
            <code className="font-mono">pdb_id</code> nor a{" "}
            <code className="font-mono">structure_url</code>; displaying schematic 3D backbone placeholder.
          </div>
        )}
        <MolstarViewport
          pdbId={structure?.pdb_id ?? "4HHB"}
          structureUrl={structure?.structure_url ?? null}
          chainId={structure?.chain_id ?? null}
          resolution={structure?.resolution ?? null}
          experimentalMethod={structure?.experimental_method ?? null}
          structureType={structure?.structure_type ?? "experimental"}
        />
      </Card>
    </div>
  );
}
