"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Frown, MessageSquareCode } from "lucide-react";

import type { Protein } from "@/types/api";

type DetailTab = "Overview" | "Sequence" | "Provenance" | "Annotations";

const TABS: readonly DetailTab[] = ["Overview", "Sequence", "Provenance", "Annotations"] as const;

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function renderAnnotationValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value == null) return "—";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Read-only, real-data protein detail view.
 *
 * Renders only fields actually returned by `GET /api/v1/proteins/{protein_id}`.
 * It never fabricates structure, construct, evidence, or dossier information.
 */
export function ProteinRecordView({ protein }: { protein: Protein }) {
  const [activeTab, setActiveTab] = useState<DetailTab>("Overview");
  const annotationEntries = Object.entries(protein.annotations ?? {});

  return (
    <div className="ps-scrollbar flex h-full flex-col overflow-y-auto bg-[#050505] px-5 py-6 sm:px-7 lg:pb-24">
      {/* Breadcrumb & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2026] pb-4">
        <div className="flex items-center gap-4">
          <Link
            href="/proteins"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 transition-colors hover:text-[#DFFF00]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Registry</span>
          </Link>
          <Link
            href="/explore"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-500 transition-colors hover:text-[#00E5FF]"
          >
            <span>Explore</span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded border border-[#2C3038] bg-[#14161A] px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
            Persisted Record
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
            {protein.accession}
          </span>
          <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-xs text-[#00E5FF]">
            {protein.source}
          </span>
          <span className="rounded border border-[#272A32] bg-[#111216] px-2 py-0.5 font-mono text-[11px] uppercase text-zinc-300">
            UniProt-derived
          </span>
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
          {protein.name}
        </h1>

        <p className="font-mono text-xs text-zinc-400">
          {protein.organism ?? "Organism not provided"}
          {" • "}
          {protein.sequence_length != null ? `${protein.sequence_length} aa` : "Length not provided"}
        </p>

        <dl className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">Organism</dt>
            <dd className="mt-1 truncate text-xs font-medium text-zinc-100" title={protein.organism ?? undefined}>
              {protein.organism ?? "—"}
            </dd>
          </div>
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Sequence Length
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-white">
              {protein.sequence_length != null ? `${protein.sequence_length} aa` : "—"}
            </dd>
          </div>
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">Source</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-[#00E5FF]">{protein.source}</dd>
          </div>
          <div className="rounded border border-[#21242B] bg-[#101010] p-2.5">
            <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">Ingested</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-zinc-200">
              {formatDateTime(protein.created_at)}
            </dd>
          </div>
        </dl>
      </header>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Protein Record Tabs"
        className="mt-6 flex flex-wrap items-center gap-1 border-b border-[#22252C]"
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
                <span className="absolute inset-x-0 -bottom-px h-[2px] bg-[#DFFF00]" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex-1 space-y-5" role="tabpanel">
        {activeTab === "Overview" && (
          <div className="space-y-5">
            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Identifiers
              </h2>
              <dl className="mt-3 divide-y divide-[#1B1E24] text-xs">
                <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                  <dt className="text-zinc-500">Internal ProtSynth UUID</dt>
                  <dd className="break-all font-mono text-zinc-200">{protein.id}</dd>
                </div>
                <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                  <dt className="text-zinc-500">UniProt Accession</dt>
                  <dd className="font-mono text-zinc-200">{protein.accession}</dd>
                </div>
                <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                  <dt className="text-zinc-500">Canonical Name</dt>
                  <dd className="text-zinc-200">{protein.name}</dd>
                </div>
              </dl>
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Gene Names
              </h2>
              {protein.gene_names.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {protein.gene_names.map((gene) => (
                    <span
                      key={gene}
                      className="rounded border border-[#272A32] bg-[#0B0B0B] px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                    >
                      {gene}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-zinc-500">No gene names recorded for this entry.</p>
              )}
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Related Research
              </h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <Link
                  href={`/dossiers?protein_id=${encodeURIComponent(protein.id)}`}
                  className="flex items-center justify-between rounded border border-[#262930] bg-[#0B0B0B] px-3 py-2 text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                >
                  <span>Dossiers</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href={`/evidence?entity_type=protein&entity_id=${encodeURIComponent(protein.id)}`}
                  className="flex items-center justify-between rounded border border-[#262930] bg-[#0B0B0B] px-3 py-2 text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                >
                  <span>Evidence</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href={`/structures?protein_id=${encodeURIComponent(protein.id)}`}
                  className="flex items-center justify-between rounded border border-[#262930] bg-[#0B0B0B] px-3 py-2 text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                >
                  <span>Structures</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
                Dossiers, evidence, and structures are separate persisted resources. Each page shows
                only real records for this protein.
              </p>
            </section>

            <section className="ps-panel rounded p-4">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Scope
              </h2>
              <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-zinc-400">
                <Frown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                <span>
                  Constructs, 3D structures, evidence, and dossiers are separate scientific resources
                  and are not part of this protein record response. They are intentionally not shown
                  here rather than being fabricated.
                </span>
              </p>
            </section>
          </div>
        )}

        {activeTab === "Sequence" && (
          <section className="ps-panel rounded p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Canonical Sequence
              </h2>
              {protein.sequence_length != null && (
                <span className="font-mono text-[11px] text-zinc-500">
                  {protein.sequence_length} residues
                </span>
              )}
            </div>
            {protein.sequence ? (
              <div className="mt-2.5 max-h-96 overflow-auto rounded border border-[#1D2026] bg-[#080808] p-3 font-mono text-xs leading-relaxed tracking-wider text-zinc-300">
                <p className="break-all whitespace-pre-wrap">{protein.sequence}</p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-zinc-500">
                No sequence was provided by the source for this entry.
              </p>
            )}
          </section>
        )}

        {activeTab === "Provenance" && (
          <section className="ps-panel rounded p-4">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              Scientific Provenance
            </h2>
            <dl className="mt-3 divide-y divide-[#1B1E24] text-xs">
              <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                <dt className="text-zinc-500">Source</dt>
                <dd className="font-mono text-zinc-200">{protein.source}</dd>
              </div>
              <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                <dt className="text-zinc-500">Sequence Checksum</dt>
                <dd className="break-all font-mono text-zinc-200">
                  {protein.sequence_checksum ?? "—"}
                </dd>
              </div>
              <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                <dt className="text-zinc-500">Retrieved At</dt>
                <dd className="font-mono text-zinc-200">{formatDateTime(protein.retrieved_at)}</dd>
              </div>
              <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                <dt className="text-zinc-500">Record Created</dt>
                <dd className="font-mono text-zinc-200">{formatDateTime(protein.created_at)}</dd>
              </div>
              <div className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center">
                <dt className="text-zinc-500">Record Updated</dt>
                <dd className="font-mono text-zinc-200">{formatDateTime(protein.updated_at)}</dd>
              </div>
            </dl>
          </section>
        )}

        {activeTab === "Annotations" && (
          <section className="ps-panel rounded p-4">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              Source Annotations
            </h2>
            {annotationEntries.length > 0 ? (
              <dl className="mt-3 divide-y divide-[#1B1E24] text-xs">
                {annotationEntries.map(([key, value]) => (
                  <div key={key} className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-start">
                    <dt className="font-mono text-zinc-500">{key}</dt>
                    <dd className="max-w-full break-words font-mono text-zinc-200 sm:max-w-[60%] sm:text-right">
                      {renderAnnotationValue(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-xs text-zinc-500">No additional annotations recorded.</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}