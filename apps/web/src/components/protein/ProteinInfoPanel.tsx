"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, MessageSquareCode, Search } from "lucide-react";

import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useConstruct } from "@/features/constructs/hooks/useConstruct";
import { useEvidence } from "@/features/evidence/hooks/useEvidence";
import {
  extractProteinChecksum,
  extractProteinProvenance,
} from "@/features/proteins/api/protein-api";
import type { Protein, Structure } from "@/types/api";

type DetailTab = "Overview" | "Structure" | "Function" | "Details";

const TABS: readonly DetailTab[] = [
  "Overview",
  "Structure",
  "Function",
  "Details",
] as const;

interface ProteinInfoPanelProps {
  protein: Protein;
  resolvedVia?: "direct_id" | "search_lookup" | "list_lookup" | null;
  activeStructure: Structure | null;
  isStructureLoading: boolean;
  structureErrorMsg: string | null;
  onLoadStructureById: (structureId: string) => void;
}

export function ProteinInfoPanel({
  protein,
  resolvedVia = null,
  activeStructure,
  isStructureLoading,
  structureErrorMsg,
  onLoadStructureById,
}: ProteinInfoPanelProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>("Overview");
  const [structureIdDraft, setStructureIdDraft] = useState("");
  const [constructIdDraft, setConstructIdDraft] = useState("");
  const [evidenceIdDraft, setEvidenceIdDraft] = useState("");

  const {
    construct,
    isLoading: isConstructLoading,
    error: constructError,
    fetchById: fetchConstruct,
  } = useConstruct();

  const {
    evidence,
    isLoading: isEvidenceLoading,
    error: evidenceError,
    fetchById: fetchEvidence,
  } = useEvidence();

  const provenance = extractProteinProvenance(
    protein.annotations,
    protein.source,
    protein.accession,
    protein.retrieved_at
  );
  const checksum = extractProteinChecksum(protein);

  const seqLength =
    protein.sequence_length ?? (protein.sequence ? protein.sequence.length : null);
  const approxMwKda =
    seqLength !== null ? `${((seqLength * 110) / 1000).toFixed(2)} kDa (est.)` : "Unavailable";

  const handleStructureSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!structureIdDraft.trim()) return;
    onLoadStructureById(structureIdDraft.trim());
  };

  const handleConstructSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!constructIdDraft.trim()) return;
    void fetchConstruct(constructIdDraft.trim());
  };

  const handleEvidenceSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!evidenceIdDraft.trim()) return;
    void fetchEvidence(evidenceIdDraft.trim());
  };

  const annotationEntries = Object.entries(protein.annotations ?? {}).filter(
    ([key]) => key !== "provenance"
  );

  return (
    <div className="ps-scrollbar flex h-full flex-col overflow-y-auto bg-[#050505] px-5 py-6 sm:px-7 lg:pb-24">
      {/* Breadcrumb & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2026] pb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 transition-colors hover:text-[#DFFF00]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>

        <div className="flex items-center gap-2">
          <span className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
            LIVE RECORD • {resolvedVia ?? "direct_id"}
          </span>
          <Link
            href="/chat"
            className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[#DFFF00] transition-colors hover:bg-[#DFFF00] hover:text-[#050505]"
          >
            <MessageSquareCode className="h-3 w-3" aria-hidden="true" />
            <span>Ask AI</span>
          </Link>
        </div>
      </div>

      {/* Header Metadata Summary */}
      <header className="mt-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[#DFFF00]/50 bg-[#DFFF00]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#DFFF00]">
            Accession {protein.accession}
          </span>
          <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-xs uppercase text-[#00E5FF]">
            Source: {protein.source}
          </span>
          {activeStructure?.pdb_id && (
            <span className="rounded border border-[#A855F7]/40 bg-[#A855F7]/15 px-2 py-0.5 font-mono text-xs font-semibold text-[#A855F7]">
              PDB {activeStructure.pdb_id}
            </span>
          )}
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
          {protein.name}
        </h1>

        <p className="font-mono text-xs text-zinc-400">
          Internal UUID: <span className="text-zinc-200">{protein.id}</span>
        </p>

        {/* Core Scientific Telemetry Grid */}
        <dl className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Organism
            </dt>
            <dd
              className="mt-1 truncate text-xs font-medium text-zinc-100"
              title={protein.organism ?? "Unavailable"}
            >
              {protein.organism ?? "Unavailable"}
            </dd>
          </div>

          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Length / Mass
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-white">
              {seqLength !== null ? `${seqLength} aa` : "Unavailable"}
              <span className="block text-[10px] font-normal text-zinc-400">
                {approxMwKda}
              </span>
            </dd>
          </div>

          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Genes
            </dt>
            <dd className="mt-1 truncate font-mono text-xs font-semibold text-[#DFFF00]">
              {protein.gene_names.length > 0
                ? protein.gene_names.join(", ")
                : "Unavailable"}
            </dd>
          </div>

          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Structure Mode
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold uppercase text-[#00E5FF]">
              {activeStructure ? activeStructure.structure_type : "None Loaded"}
            </dd>
          </div>
        </dl>
      </header>

      {/* Scientific Section Tabs: Overview | Structure | Function | Details */}
      <div
        role="tablist"
        aria-label="Protein Information Tabs"
        className="mt-6 flex items-center gap-1 border-b border-[#22252C]"
      >
        {TABS.map((tab) => {
          const selected = tab === activeTab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab)}
              className={`relative px-3.5 py-2.5 text-xs font-medium tracking-wide transition-colors sm:text-sm ${
                selected ? "text-[#DFFF00]" : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {tab}
              {selected && (
                <span
                  className="absolute inset-x-0 -bottom-px h-[2px] bg-[#DFFF00]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content Area */}
      <div className="mt-5 flex-1 space-y-5" role="tabpanel">
        {activeTab === "Overview" && (
          <div className="space-y-5">
            {/* Provenance & Checksum Card */}
            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Retrieval Provenance & Integrity
              </h2>
              <dl className="mt-3 grid gap-2.5 font-mono text-xs sm:grid-cols-2">
                <div className="rounded border border-[#1E2026] bg-[#0B0B0B] p-2.5">
                  <dt className="text-[10px] uppercase text-zinc-500">Source Database</dt>
                  <dd className="mt-0.5 text-[#00E5FF]">
                    {provenance.source_name ?? protein.source}
                  </dd>
                </div>
                <div className="rounded border border-[#1E2026] bg-[#0B0B0B] p-2.5">
                  <dt className="text-[10px] uppercase text-zinc-500">Source Identifier</dt>
                  <dd className="mt-0.5 text-[#DFFF00]">
                    {provenance.source_identifier ?? protein.accession}
                  </dd>
                </div>
                <div className="rounded border border-[#1E2026] bg-[#0B0B0B] p-2.5 sm:col-span-2">
                  <dt className="text-[10px] uppercase text-zinc-500">
                    Sequence Checksum (SHA-256)
                  </dt>
                  <dd className="mt-0.5 break-all text-zinc-200">
                    {checksum ?? "Unavailable on this record"}
                  </dd>
                </div>
                {provenance.source_url && (
                  <div className="rounded border border-[#1E2026] bg-[#0B0B0B] p-2.5 sm:col-span-2">
                    <dt className="text-[10px] uppercase text-zinc-500">Source URL</dt>
                    <dd className="mt-0.5 break-all text-zinc-300">
                      {provenance.source_url}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {/* Associated Construct Inspector (`GET /api/v1/constructs/{id}`) */}
            <section className="ps-panel space-y-3 rounded p-4">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
                  GET /api/v1/constructs/&#123;construct_id&#125;
                </span>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  Inspect Experimental Construct by ID
                </h2>
              </div>

              <form onSubmit={handleConstructSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={constructIdDraft}
                  onChange={(e) => setConstructIdDraft(e.target.value)}
                  placeholder="Enter Construct UUID..."
                  aria-label="Construct UUID"
                  className="h-9 flex-1 rounded border border-[#272A31] bg-[#0B0B0B] px-3 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isConstructLoading || !constructIdDraft.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Load Construct</span>
                </button>
              </form>

              {isConstructLoading && <LoadingSkeleton rows={2} />}
              {constructError && (
                <ErrorState
                  title={`Construct Lookup Failed (${constructError.code})`}
                  message={constructError.message}
                />
              )}
              {construct && (
                <div className="rounded border border-[#242830] bg-[#0B0B0B] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1C1F26] pb-2">
                    <span className="font-semibold text-white">
                      {construct.construct_name}
                    </span>
                    <span className="font-mono text-[10px] text-[#DFFF00]">
                      UUID: {construct.id}
                    </span>
                  </div>
                  <dl className="mt-2.5 grid gap-2 font-mono text-[11px] text-zinc-300 sm:grid-cols-2">
                    <div>
                      <dt className="text-zinc-500">Residue Span</dt>
                      <dd>
                        {construct.start_residue ?? "?"} – {construct.end_residue ?? "?"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Expression Host</dt>
                      <dd>{construct.expression_host ?? "Unavailable"}</dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Mutations</dt>
                      <dd>
                        {construct.mutations.length > 0
                          ? construct.mutations.join(", ")
                          : "Wild-type / None"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Tags</dt>
                      <dd>
                        {construct.tags.length > 0 ? construct.tags.join(", ") : "Untagged"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Reported Outcome</dt>
                      <dd>{construct.reported_outcome ?? "Unavailable"}</dd>
                    </div>
                    {construct.coordinate_system && (
                      <div>
                        <dt className="text-zinc-500">Coordinate Frame</dt>
                        <dd className="text-[#00E5FF]">{construct.coordinate_system}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "Structure" && (
          <div className="space-y-5">
            {/* Structure Lookup (`GET /api/v1/structures/{id}`) */}
            <section className="ps-panel space-y-3 rounded p-4">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
                  GET /api/v1/structures/&#123;structure_id&#125;
                </span>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  Load Structure Metadata & Update 3D Viewer
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Fetch persisted structure metadata by UUID and synchronize valid PDB/structure coordinates with the Mol* 3D viewport.
                </p>
              </div>

              <form onSubmit={handleStructureSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={structureIdDraft}
                  onChange={(e) => setStructureIdDraft(e.target.value)}
                  placeholder="Enter Structure UUID..."
                  aria-label="Structure UUID"
                  className="h-9 flex-1 rounded border border-[#272A31] bg-[#0B0B0B] px-3 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isStructureLoading || !structureIdDraft.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Load Structure</span>
                </button>
              </form>

              {isStructureLoading && <LoadingSkeleton rows={2} />}
              {structureErrorMsg && (
                <ErrorState title="Structure Lookup Failed" message={structureErrorMsg} />
              )}

              {activeStructure ? (
                <dl className="mt-3 grid grid-cols-2 gap-2.5 rounded border border-[#242830] bg-[#0B0B0B] p-3.5 font-mono text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-[10px] text-zinc-500">PDB ID</dt>
                    <dd className="mt-0.5 font-semibold text-[#DFFF00]">
                      {activeStructure.pdb_id ?? "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-zinc-500">Structure Type</dt>
                    <dd className="mt-0.5 uppercase text-[#00E5FF]">
                      {activeStructure.structure_type}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-zinc-500">Resolution</dt>
                    <dd className="mt-0.5 text-zinc-100">
                      {activeStructure.resolution !== null
                        ? `${activeStructure.resolution} Å`
                        : "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-zinc-500">Method</dt>
                    <dd className="mt-0.5 text-zinc-200">
                      {activeStructure.experimental_method ?? "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-zinc-500">Chain ID</dt>
                    <dd className="mt-0.5 text-zinc-200">
                      {activeStructure.chain_id ?? "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-zinc-500">Coverage</dt>
                    <dd className="mt-0.5 text-zinc-200">
                      {activeStructure.sequence_coverage !== null
                        ? `${Math.round(activeStructure.sequence_coverage * 100)}%`
                        : "Unavailable"}
                    </dd>
                  </div>
                  {activeStructure.construct_id && (
                    <div className="col-span-2 sm:col-span-3">
                      <dt className="text-[10px] text-zinc-500">Linked Construct ID</dt>
                      <dd className="mt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setConstructIdDraft(activeStructure.construct_id!);
                            setActiveTab("Overview");
                            void fetchConstruct(activeStructure.construct_id!);
                          }}
                          className="text-[#DFFF00] hover:underline"
                        >
                          {activeStructure.construct_id} (Inspect Construct →)
                        </button>
                      </dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="rounded border border-[#1E2127] bg-[#0B0B0B] p-3 text-xs text-zinc-400">
                  No `StructureRead` UUID loaded yet. Enter a Structure UUID above or visit{" "}
                  <Link href="/structures" className="text-[#DFFF00] hover:underline">
                    /structures
                  </Link>{" "}
                  to inspect persisted 3D structure metadata.
                </p>
              )}
            </section>
          </div>
        )}

        {activeTab === "Function" && (
          <div className="space-y-5">
            {/* Annotations from Persisted Record */}
            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Persisted Functional & Source Annotations
              </h2>
              {annotationEntries.length === 0 ? (
                <p className="mt-2 text-xs text-zinc-400">
                  No additional functional annotation keys stored on this `ProteinRead` record.
                </p>
              ) : (
                <dl className="mt-3 divide-y divide-[#1B1E24] font-mono text-xs">
                  {annotationEntries.map(([key, value]) => (
                    <div key={key} className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                      <dt className="text-zinc-500">{key}</dt>
                      <dd className="break-all text-zinc-200">
                        {typeof value === "string" || typeof value === "number"
                          ? String(value)
                          : JSON.stringify(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>

            {/* Associated Evidence Lookup (`GET /api/v1/evidence/{id}`) */}
            <section className="ps-panel space-y-3 rounded p-4">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#00E5FF]">
                  GET /api/v1/evidence/&#123;evidence_id&#125;
                </span>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  Inspect Claim-Level Evidence Record
                </h2>
              </div>

              <form onSubmit={handleEvidenceSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={evidenceIdDraft}
                  onChange={(e) => setEvidenceIdDraft(e.target.value)}
                  placeholder="Enter Evidence UUID..."
                  aria-label="Evidence UUID"
                  className="h-9 flex-1 rounded border border-[#272A31] bg-[#0B0B0B] px-3 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isEvidenceLoading || !evidenceIdDraft.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-50"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Load Evidence</span>
                </button>
              </form>

              {isEvidenceLoading && <LoadingSkeleton rows={2} />}
              {evidenceError && (
                <ErrorState
                  title={`Evidence Lookup Failed (${evidenceError.code})`}
                  message={evidenceError.message}
                />
              )}
              {evidence && (
                <div className="space-y-2 rounded border border-[#242830] bg-[#0B0B0B] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#00E5FF]">
                      {evidence.evidence_type}
                    </span>
                    <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#DFFF00]">
                      verification_status: {evidence.verification_status}
                    </span>
                  </div>
                  <p className="font-medium text-white">{evidence.extracted_claim}</p>
                  {evidence.source_excerpt && (
                    <blockquote className="border-l-2 border-[#DFFF00]/50 pl-3 italic text-zinc-400">
                      &ldquo;{evidence.source_excerpt}&rdquo;
                    </blockquote>
                  )}
                  <div className="flex flex-wrap gap-3 pt-1 font-mono text-[10px] text-zinc-400">
                    <span>
                      confidence:{" "}
                      {evidence.confidence !== null ? evidence.confidence.toFixed(2) : "null"}
                    </span>
                    <span>
                      entity: {evidence.entity_type} ({evidence.entity_id})
                    </span>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "Details" && (
          <div className="space-y-5">
            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Canonical Amino Acid Sequence
              </h2>
              <div className="mt-2.5 max-h-60 overflow-y-auto break-all rounded border border-[#1D2026] bg-[#080808] p-3 font-mono text-xs leading-relaxed tracking-wider text-zinc-200 ps-scrollbar">
                {protein.sequence ?? "Sequence is null on this persisted record."}
              </div>
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Database Timestamps & Audit Fields
              </h2>
              <dl className="mt-3 divide-y divide-[#1B1E24] font-mono text-xs">
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">Internal UUID</dt>
                  <dd className="text-zinc-200">{protein.id}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">Canonical Accession</dt>
                  <dd className="text-zinc-200">{protein.accession}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">Created At</dt>
                  <dd className="text-zinc-200">{protein.created_at}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">Updated At</dt>
                  <dd className="text-zinc-200">{protein.updated_at}</dd>
                </div>
                {protein.retrieved_at && (
                  <div className="flex justify-between py-2">
                    <dt className="text-zinc-500">Retrieved At</dt>
                    <dd className="text-zinc-200">{protein.retrieved_at}</dd>
                  </div>
                )}
              </dl>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
