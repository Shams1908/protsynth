"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";

import { DEMO_PROTEIN_CATALOG } from "@/data/mock-proteins";

export default function ExplorePage() {
  const [query, setQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DEMO_PROTEIN_CATALOG.filter((p) => {
      const matchesMethod =
        methodFilter === "ALL" || p.experimentalMethod === methodFilter;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.pdbId.toLowerCase().includes(q) ||
        p.uniprotId.toLowerCase().includes(q) ||
        p.organism.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q));
      return matchesMethod && matchesQuery;
    });
  }, [query, methodFilter]);

  return (
    <div className="space-y-6 pb-16">
      <header className="flex flex-col justify-between gap-4 border-b border-[#1E2127] pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
            Target Registry • Demo Catalog
          </span>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Explore Protein Structures
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Inspect multi-chain macromolecules, experimental resolutions, and functional annotations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {["ALL", "X-RAY DIFFRACTION", "ELECTRON MICROSCOPY"].map((method) => (
            <button
              key={method}
              type="button"
              onClick={() => setMethodFilter(method)}
              className={`rounded border px-3 py-1.5 font-mono text-[11px] transition-colors ${
                methodFilter === method
                  ? "border-[#DFFF00] bg-[#DFFF00] font-semibold text-[#050505]"
                  : "border-[#262930] bg-[#101010] text-zinc-300 hover:border-zinc-500"
              }`}
            >
              {method === "ALL" ? "All Methods" : method}
            </button>
          ))}
        </div>
      </header>

      {/* Search Filter */}
      <div className="relative max-w-xl">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by PDB ID, protein name, organism, or domain tag..."
          aria-label="Filter proteins"
          className="h-10 w-full rounded border border-[#282B31] bg-[#101010] pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:border-[#DFFF00]/65 focus:outline-none"
        />
      </div>

      {/* Results Grid */}
      {filtered.length === 0 ? (
        <div className="rounded border border-dashed border-[#2A2D35] bg-[#101010] p-10 text-center">
          <p className="text-sm font-semibold text-zinc-200">
            No matching demo structures found
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Clear your search filter or reset the experimental method selector.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((protein) => (
            <article
              key={protein.id}
              className="ps-panel ps-panel-hover flex flex-col justify-between rounded p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-xs font-bold text-[#DFFF00]">
                    PDB {protein.pdbId}
                  </span>
                  <span className="font-mono text-[11px] text-[#00E5FF]">
                    {protein.chains.length}{" "}
                    {protein.chains.length === 1 ? "Chain" : "Chains"}
                  </span>
                </div>

                <h2 className="mt-3 text-base font-semibold text-white">
                  {protein.name}
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                  {protein.organism} • UniProt {protein.uniprotId}
                </p>

                <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-zinc-400">
                  {protein.functionSummary}
                </p>
              </div>

              <div className="mt-5 border-t border-[#1D2026] pt-3">
                <div className="mb-3 flex items-center justify-between font-mono text-[11px] text-zinc-400">
                  <span>{protein.molecularWeightKda} kDa</span>
                  <span>
                    {protein.resolutionAngstrom
                      ? `${protein.resolutionAngstrom} Å`
                      : "Predicted"}
                  </span>
                </div>

                <Link
                  href={`/protein/${encodeURIComponent(protein.id)}`}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-[#2C3038] bg-[#15171C] py-2 font-mono text-xs font-medium text-zinc-100 transition-colors hover:border-[#DFFF00] hover:bg-[#DFFF00] hover:text-[#050505]"
                >
                  <span>Open 3D Workstation</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
