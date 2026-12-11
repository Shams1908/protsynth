"use client";

import Link from "next/link";
import { ArrowUpRight, Eye } from "lucide-react";

import type { ProteinCatalogItem } from "@/types/protsynth";

interface RecentProteinsProps {
  proteins: ProteinCatalogItem[];
  activeProteinId: string;
  onSelectForViewer: (protein: ProteinCatalogItem) => void;
}

/**
 * Displays Top / Example Proteins with structural thumbnail motif, short functional
 * description, quick preview in the right 3D viewer, and direct link to `/protein/[id]`.
 */
export function RecentProteins({
  proteins,
  activeProteinId,
  onSelectForViewer,
}: RecentProteinsProps) {
  return (
    <section className="ps-panel rounded p-4 sm:p-5" aria-label="Top Proteins">
      <div className="flex items-center justify-between border-b border-[#1E2025] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Top Proteins
            </h2>
            <span className="rounded border border-[#2C3038] bg-[#15171C] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-zinc-400">
              DEMO CATALOG
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Select a structure to preview in 3D or open its full scientific dossier
          </p>
        </div>

        <Link
          href="/explore"
          className="font-mono text-xs text-[#DFFF00] hover:underline"
        >
          View all →
        </Link>
      </div>

      {proteins.length === 0 ? (
        <div className="mt-4 rounded border border-dashed border-[#272A30] bg-[#0B0B0B] px-4 py-8 text-center">
          <p className="text-xs font-medium text-zinc-300">
            No matching proteins in demo catalog
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Try searching for 4HHB, Hemoglobin, p53, 6VXX, GFP, or ABL1.
          </p>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-[#1A1C21]">
          {proteins.map((protein) => {
            const isSelected = protein.id === activeProteinId;
            return (
              <li
                key={protein.id}
                className={`flex flex-col gap-3 py-3.5 transition-colors first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between ${
                  isSelected ? "bg-[#141612]/60 -mx-2 rounded px-2" : ""
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {/* Small Structure Thumbnail SVG Motif */}
                  <button
                    type="button"
                    onClick={() => onSelectForViewer(protein)}
                    title={`Load ${protein.pdbId} in 3D viewer`}
                    aria-label={`Load ${protein.name} in 3D viewer`}
                    className={`relative flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded border bg-[#080808] transition-colors ${
                      isSelected
                        ? "border-[#DFFF00]/70 shadow-lime-glow-sm"
                        : "border-[#252830] hover:border-zinc-500"
                    }`}
                  >
                    <svg
                      viewBox="0 0 36 36"
                      className="h-7 w-7"
                      aria-hidden="true"
                    >
                      {protein.chains.slice(0, 4).map((chain, idx) => {
                        const cx = 11 + (idx % 2) * 14;
                        const cy = 11 + Math.floor(idx / 2) * 14;
                        return (
                          <circle
                            key={chain.chainId}
                            cx={cx}
                            cy={cy}
                            r="5.2"
                            fill="none"
                            stroke={chain.defaultColor}
                            strokeWidth="2.2"
                          />
                        );
                      })}
                    </svg>
                    <span className="font-mono text-[8px] font-bold text-zinc-400">
                      {protein.pdbId}
                    </span>
                  </button>

                  {/* Name & Functional Description */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/protein/${encodeURIComponent(protein.id)}`}
                        className="truncate text-sm font-semibold text-zinc-100 transition-colors hover:text-[#DFFF00]"
                      >
                        {protein.name}
                      </Link>
                      <span className="rounded border border-[#282B33] bg-[#14161A] px-1.5 py-0.5 font-mono text-[10px] text-[#00E5FF]">
                        {protein.chains.length}{" "}
                        {protein.chains.length === 1 ? "Chain" : "Chains"}
                      </span>
                    </div>

                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                      {protein.functionSummary}
                    </p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-zinc-500">
                      <span>Organism: {protein.organism}</span>
                      <span>UniProt: {protein.uniprotId}</span>
                    </div>
                  </div>
                </div>

                {/* Actions: Preview in 3D + Detail Page Link */}
                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => onSelectForViewer(protein)}
                    className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                      isSelected
                        ? "border-[#DFFF00]/50 bg-[#DFFF00]/15 text-[#DFFF00]"
                        : "border-[#272A30] bg-[#121316] text-zinc-300 hover:border-zinc-500 hover:text-white"
                    }`}
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>{isSelected ? "Active 3D" : "3D View"}</span>
                  </button>

                  <Link
                    href={`/protein/${encodeURIComponent(protein.id)}`}
                    className="inline-flex items-center gap-1 rounded border border-[#2A2D35] bg-[#15171B] px-2.5 py-1.5 font-mono text-[11px] font-medium text-zinc-100 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                  >
                    <span>Inspect</span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
