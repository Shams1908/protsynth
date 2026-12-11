"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, MessageSquareCode } from "lucide-react";

import type { ProteinCatalogItem } from "@/types/protsynth";

type DetailTab = "Overview" | "Structure" | "Function" | "Details";

const TABS: readonly DetailTab[] = [
  "Overview",
  "Structure",
  "Function",
  "Details",
] as const;

interface ProteinInfoPanelProps {
  protein: ProteinCatalogItem;
  isFallbackRecord?: boolean;
  requestedId?: string;
}

export function ProteinInfoPanel({
  protein,
  isFallbackRecord = false,
  requestedId,
}: ProteinInfoPanelProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>("Overview");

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
          <span className="rounded border border-[#2C3038] bg-[#14161A] px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
            DEMO RECORD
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

      {/* Optional Notice if unknown ID fell back or is awaiting backend ingestion */}
      {isFallbackRecord && requestedId && (
        <div
          role="status"
          className="mt-4 rounded border border-[#2D313A] bg-[#101010] px-3.5 py-2.5 text-xs text-zinc-300"
        >
          Target <span className="font-mono font-semibold text-[#DFFF00]">{requestedId}</span> is not yet persisted in the local database. Showing closest reference model (<span className="font-mono">{protein.pdbId}</span>) in Demo Mode.
        </div>
      )}

      {/* Header Metadata Summary */}
      <header className="mt-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[#DFFF00]/50 bg-[#DFFF00]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#DFFF00]">
            PDB {protein.pdbId}
          </span>
          <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-xs text-[#00E5FF]">
            UniProt {protein.uniprotId}
          </span>
          <span className="rounded border border-[#272A32] bg-[#111216] px-2 py-0.5 font-mono text-[11px] uppercase text-zinc-300">
            {protein.structureType}
          </span>
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
          {protein.name}
        </h1>

        <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
          {protein.functionSummary}
        </p>

        {/* Core Scientific Telemetry Grid */}
        <dl className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Organism
            </dt>
            <dd className="mt-1 truncate text-xs font-medium text-zinc-100" title={protein.organism}>
              {protein.organism}
            </dd>
          </div>

          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Mol. Weight
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-white">
              {protein.molecularWeightKda} kDa
            </dd>
          </div>

          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Resolution
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-[#DFFF00]">
              {protein.resolutionAngstrom ? `${protein.resolutionAngstrom} Å` : "Predicted"}
            </dd>
          </div>

          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Assembly
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-[#00E5FF]">
              {protein.chains.length} {protein.chains.length === 1 ? "Chain" : "Chains"}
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
                selected
                  ? "text-[#DFFF00]"
                  : "text-zinc-400 hover:text-zinc-100"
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
            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Scientific Description
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-300 sm:text-sm">
                {protein.description}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {protein.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-[#272A32] bg-[#0B0B0B] px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Polypeptide & Macromolecular Chains ({protein.chains.length})
              </h2>
              <ul className="mt-3 space-y-2">
                {protein.chains.map((chain) => (
                  <li
                    key={chain.chainId}
                    className="flex flex-col justify-between gap-1 rounded border border-[#1E2127] bg-[#0B0B0B] p-3 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: chain.defaultColor }}
                      />
                      <div>
                        <span className="font-mono text-xs font-semibold text-white">
                          Chain {chain.chainId} — {chain.name}
                        </span>
                        <span className="block text-[11px] text-zinc-400">
                          {chain.region} • {chain.role}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400">
                      Residues {chain.residueRange} ({chain.residueCount} aa)
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {activeTab === "Structure" && (
          <div className="space-y-5">
            <section className="ps-panel rounded p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                  Experimental & Geometric Parameters
                </h2>
                <span className="font-mono text-[11px] text-[#DFFF00]">
                  {protein.experimentalMethod}
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div className="rounded border border-[#1E2026] bg-[#0B0B0B] p-2.5">
                  <dt className="text-zinc-500">Structure Source</dt>
                  <dd className="mt-0.5 font-mono text-zinc-100">RCSB PDB ({protein.pdbId})</dd>
                </div>
                <div className="rounded border border-[#1E2026] bg-[#0B0B0B] p-2.5">
                  <dt className="text-zinc-500">Sequence Length</dt>
                  <dd className="mt-0.5 font-mono text-zinc-100">{protein.sequenceLength} residues</dd>
                </div>
                <div className="rounded border border-[#1E2026] bg-[#0B0B0B] p-2.5">
                  <dt className="text-zinc-500">Confidence / Quality</dt>
                  <dd className="mt-0.5 font-mono text-[#DFFF00]">
                    {(protein.confidenceScore * 100).toFixed(0)}% Validated
                  </dd>
                </div>
              </dl>
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Secondary Structure & Domain Motifs
              </h2>
              <div className="mt-3 space-y-2.5">
                {protein.secondaryStructures.map((motif) => (
                  <div
                    key={`${motif.chainId}-${motif.label}`}
                    className="rounded border border-[#1F2229] bg-[#0B0B0B] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#00E5FF]">
                          {motif.type}
                        </span>
                        <span className="text-xs font-semibold text-white">
                          {motif.label}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-zinc-400">
                        Chain {motif.chainId} • {motif.range}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-400">{motif.notes}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === "Function" && (
          <div className="space-y-5">
            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Biological Processes
              </h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {protein.biologicalProcess.map((proc) => (
                  <li
                    key={proc}
                    className="flex items-center gap-2 rounded border border-[#1F2228] bg-[#0B0B0B] px-3 py-2 text-xs text-zinc-200"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DFFF00]" />
                    <span>{proc}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Catalytic, Allosteric & Ligand-Binding Regions
              </h2>
              <div className="mt-3 space-y-2.5">
                {protein.catalyticOrBindingSites.map((site) => (
                  <div
                    key={site.label}
                    className="rounded border border-[#1F2229] bg-[#0B0B0B] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#DFFF00]">
                        {site.label}
                      </span>
                      <span className="font-mono text-[10px] text-[#00E5FF]">
                        Chain {site.chainId} • {site.residues}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                      {site.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === "Details" && (
          <div className="space-y-5">
            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Canonical Sequence Preview (Primary Protomer)
              </h2>
              <div className="mt-2.5 overflow-x-auto rounded border border-[#1D2026] bg-[#080808] p-3 font-mono text-xs leading-relaxed tracking-wider text-zinc-300">
                {protein.sequencePreview}
              </div>
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Database Cross-References & Metadata
              </h2>
              <dl className="mt-3 divide-y divide-[#1B1E24] text-xs">
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">RCSB PDB Identifier</dt>
                  <dd className="font-mono text-zinc-200">{protein.pdbId}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">UniProtKB Accession</dt>
                  <dd className="font-mono text-zinc-200">{protein.uniprotId}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">Mapped Interactions</dt>
                  <dd className="font-mono text-zinc-200">{protein.interactionsCount} contacts</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-500">Record Snapshot Date</dt>
                  <dd className="font-mono text-zinc-200">{protein.lastUpdated}</dd>
                </div>
              </dl>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
