"use client";

import type { FormEvent } from "react";
import { Search, X } from "lucide-react";

interface ProteinSearchProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSearchSubmit: (query: string) => void;
}

export function ProteinSearch({
  query,
  onQueryChange,
  onSearchSubmit,
}: ProteinSearchProps) {
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSearchSubmit(query.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="w-full" role="search" aria-label="Protein Search">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search by protein name, PDB ID (e.g. 4HHB, 1TUP), or UniProt accession..."
            aria-label="Search protein targets"
            className="h-10 w-full rounded border border-[#282B31] bg-[#101010] pl-10 pr-9 text-xs text-zinc-100 placeholder-zinc-500 transition-colors focus:border-[#DFFF00]/65 focus:bg-[#131313] focus:outline-none sm:text-sm"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="submit"
          className="inline-flex h-10 shrink-0 items-center justify-center rounded border border-[#DFFF00] bg-[#DFFF00] px-5 text-xs font-semibold tracking-wide text-[#050505] shadow-lime-glow-sm transition-all hover:bg-[#EAFF4D] focus:outline-none focus:ring-2 focus:ring-[#DFFF00]/40 sm:text-sm"
        >
          Search
        </button>
      </div>
    </form>
  );
}
