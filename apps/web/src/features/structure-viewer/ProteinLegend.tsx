"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, Palette, RotateCcw } from "lucide-react";

import { COLOR_SCHEMES } from "@/lib/chain-colors";

export interface LoadedChainLegendItem {
  chainId: string;
  label: string;
  region: string;
  color: string;
  visible: boolean;
}

interface ProteinLegendProps {
  chains: LoadedChainLegendItem[];
  activeSchemeId: string;
  onToggleChainVisibility: (chainId: string) => void;
  onShowAllChains: () => void;
  onSelectColorScheme: (schemeId: string) => void;
  onRestoreDefaultColors: () => void;
}

export function ProteinLegend({
  chains,
  activeSchemeId,
  onToggleChainVisibility,
  onShowAllChains,
  onSelectColorScheme,
  onRestoreDefaultColors,
}: ProteinLegendProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [showSchemeMenu, setShowSchemeMenu] = useState(false);

  if (chains.length === 0) {
    return null;
  }

  const hiddenCount = chains.filter((c) => !c.visible).length;
  const isNonDefaultScheme = activeSchemeId !== "protsynth_default";

  return (
    <div
      className="pointer-events-auto w-64 rounded border border-[#25282E] bg-[#0B0B0B]/90 p-3 backdrop-blur-md"
      aria-label="Dynamic Protein Chain Legend"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex items-center gap-2 text-left focus:outline-none"
          aria-expanded={isExpanded}
        >
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-300">
            Chains ({chains.length})
          </span>
          {hiddenCount > 0 && (
            <span className="rounded bg-[#1B1D22] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
              {hiddenCount} hidden
            </span>
          )}
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
          )}
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowSchemeMenu((prev) => !prev)}
            title="Configure chain colour scheme"
            aria-label="Configure chain colour scheme"
            className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
              showSchemeMenu
                ? "bg-[#DFFF00]/15 text-[#DFFF00]"
                : "text-zinc-400 hover:bg-[#191B20] hover:text-zinc-100"
            }`}
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {(isNonDefaultScheme || hiddenCount > 0) && (
            <button
              type="button"
              onClick={() => {
                onRestoreDefaultColors();
                onShowAllChains();
              }}
              title="Restore default colour scheme and show all chains"
              aria-label="Restore default colour scheme"
              className="flex h-6 items-center gap-1 rounded border border-[#2C3037] bg-[#14161A] px-1.5 font-mono text-[9px] text-[#DFFF00] transition-colors hover:border-[#DFFF00]/50"
            >
              <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Palette Switcher */}
      {showSchemeMenu && (
        <div className="mt-2.5 space-y-1 border-t border-[#1D2025] pt-2">
          <p className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
            Colour Scheme
          </p>
          {Object.values(COLOR_SCHEMES).map((scheme) => {
            const selected = scheme.id === activeSchemeId;
            return (
              <button
                key={scheme.id}
                type="button"
                onClick={() => {
                  onSelectColorScheme(scheme.id);
                  setShowSchemeMenu(false);
                }}
                className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] transition-colors ${
                  selected
                    ? "bg-[#DFFF00]/15 text-[#DFFF00]"
                    : "text-zinc-300 hover:bg-[#17191E]"
                }`}
              >
                <span className="truncate">{scheme.name}</span>
                <span className="flex items-center gap-0.5">
                  {scheme.colors.slice(0, 4).map((hex) => (
                    <span
                      key={hex}
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Dynamic Chain Entries */}
      {isExpanded && (
        <ul className="mt-2.5 max-h-44 space-y-1 overflow-y-auto border-t border-[#1D2025] pt-2 ps-scrollbar">
          {chains.map((chain) => (
            <li key={chain.chainId}>
              <button
                type="button"
                onClick={() => onToggleChainVisibility(chain.chainId)}
                aria-pressed={chain.visible}
                title={`${chain.visible ? "Hide" : "Show"} Chain ${chain.chainId}`}
                className={`group flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition-colors ${
                  chain.visible
                    ? "bg-[#121316]/80 text-zinc-100 hover:bg-[#191B20]"
                    : "bg-transparent text-zinc-500 opacity-60 hover:bg-[#141619] hover:opacity-90"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{
                      backgroundColor: chain.color,
                      boxShadow: chain.visible ? `0 0 8px ${chain.color}55` : "none",
                    }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold">
                        Chain {chain.chainId}
                      </span>
                      <span className="truncate text-[11px] text-zinc-400">
                        {chain.label}
                      </span>
                    </div>
                  </div>
                </div>

                <span className="shrink-0 text-zinc-400 group-hover:text-white">
                  {chain.visible ? (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
