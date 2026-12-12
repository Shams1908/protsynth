"use client";

import type { ProteinHoverInfo } from "@/types/protsynth";
import type { LoadedChainLegendItem } from "@/features/structure-viewer/ProteinLegend";

interface ProteinInfoTooltipProps {
  info: ProteinHoverInfo | null;
  chains: LoadedChainLegendItem[];
}

export function ProteinInfoTooltip({ info, chains }: ProteinInfoTooltipProps) {
  if (!info) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none z-30 w-72 rounded border border-[#2F333B] bg-[#0B0B0B]/95 p-3.5 text-left shadow-2xl backdrop-blur-md transition-opacity duration-150"
    >
      {/* Top Identifier Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#1E2126] pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-sm"
            style={{
              backgroundColor: info.color,
              boxShadow: `0 0 8px ${info.color}80`,
            }}
          />
          <span className="truncate text-xs font-semibold text-white">
            {info.proteinName}
          </span>
        </div>
        <span className="shrink-0 rounded border border-[#DFFF00]/40 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#DFFF00]">
          PDB {info.pdbId}
        </span>
      </div>

      {/* Metadata Grid */}
      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <div>
          <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
            Organism
          </dt>
          <dd className="truncate text-zinc-200">{info.organism}</dd>
        </div>

        <div>
          <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
            Active Chain
          </dt>
          <dd className="flex items-center gap-1.5 font-mono font-medium text-zinc-100">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: info.color }}
            />
            <span>Chain {info.chainId}</span>
            {info.residueLabel && (
              <span className="text-[10px] text-[#00E5FF]">({info.residueLabel})</span>
            )}
          </dd>
        </div>

        <div className="col-span-2">
          <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
            Structural Region
          </dt>
          <dd className="text-zinc-200">{info.structuralRegion}</dd>
        </div>

        <div className="col-span-2">
          <dt className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
            Biological Function
          </dt>
          <dd className="line-clamp-2 leading-relaxed text-zinc-400">
            {info.proteinFunction}
          </dd>
        </div>
      </dl>

      {/* Compact Synchronized Chain Legend */}
      {chains.length > 0 && (
        <div className="mt-2.5 border-t border-[#1E2126] pt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {chains.map((c) => (
              <span
                key={c.chainId}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] ${
                  c.chainId === info.chainId
                    ? "border-zinc-500 bg-[#1A1C22] text-white"
                    : "border-[#22252B] bg-[#111215] text-zinc-400"
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: c.color }}
                />
                <span>{c.chainId}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
