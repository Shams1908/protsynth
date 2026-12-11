"use client";

import { useState } from "react";

import { DEMO_TREND_DATA } from "@/data/mock-proteins";
import type { TrendTimeframe } from "@/types/protsynth";

const TIMEFRAMES: readonly TrendTimeframe[] = ["7D", "30D", "90D"] as const;

export function ProteinTrendChart() {
  const [timeframe, setTimeframe] = useState<TrendTimeframe>("30D");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const series = DEMO_TREND_DATA[timeframe];

  // SVG Coordinate Geometry
  const width = 560;
  const height = 185;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = series.map((d) => d.analyzed);
  const minVal = Math.min(...values) * 0.9;
  const maxVal = Math.max(...values) * 1.06;
  const span = Math.max(1, maxVal - minVal);

  const coords = series.map((point, idx) => {
    const x =
      series.length > 1
        ? padLeft + (idx / (series.length - 1)) * plotW
        : padLeft + plotW / 2;
    const y = padTop + plotH - ((point.analyzed - minVal) / span) * plotH;
    return { ...point, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPath =
    coords.length > 1
      ? `M ${coords[0]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} ` +
        coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ") +
        ` L ${coords[coords.length - 1]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  const activePoint =
    hoveredIdx !== null ? coords[hoveredIdx] ?? coords[coords.length - 1] : coords[coords.length - 1];

  return (
    <section
      className="ps-panel rounded p-4 sm:p-5"
      aria-label="Protein Analysis Trends"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2025] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-white">
              Protein Trends
            </h2>
            <span className="rounded border border-[#2C3038] bg-[#15171C] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-zinc-400">
              DEMO
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Cumulative structural analyses & coverage trajectory ({timeframe})
          </p>
        </div>

        {/* Time Filters: 7D, 30D, 90D */}
        <div
          className="flex items-center gap-1 rounded border border-[#25282F] bg-[#0B0B0B] p-0.5"
          role="group"
          aria-label="Trend timeframe filter"
        >
          {TIMEFRAMES.map((tf) => {
            const active = tf === timeframe;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setTimeframe(tf);
                  setHoveredIdx(null);
                }}
                aria-pressed={active}
                className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-[#DFFF00] text-[#050505]"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Point Readout Bar */}
      {activePoint && (
        <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-zinc-400">
          <span>
            Period: <strong className="text-zinc-200">{activePoint.label}</strong>
          </span>
          <div className="flex items-center gap-4">
            <span>
              Analyzed:{" "}
              <strong className="text-[#DFFF00]">
                {activePoint.analyzed.toLocaleString()}
              </strong>
            </span>
            <span>
              Coverage:{" "}
              <strong className="text-[#00E5FF]">{activePoint.coverage}%</strong>
            </span>
          </div>
        </div>
      )}

      {/* Dark SVG Line Chart */}
      <div className="mt-2 w-full overflow-hidden rounded border border-[#1B1D22] bg-[#080808] p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-44 w-full overflow-visible"
          role="img"
          aria-label={`Line chart showing protein analysis trends over ${timeframe}`}
        >
          <defs>
            <linearGradient id="psLimeAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#DFFF00" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#DFFF00" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines */}
          {[0, 0.33, 0.66, 1].map((ratio, idx) => {
            const gy = padTop + ratio * plotH;
            const labelVal = Math.round(maxVal - ratio * span);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={gy}
                  x2={width - padRight}
                  y2={gy}
                  stroke="#1B1E24"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={gy + 3}
                  textAnchor="end"
                  className="fill-zinc-500 font-mono text-[9px]"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* Subtle Area Highlight */}
          {areaPath && <path d={areaPath} fill="url(#psLimeAreaFill)" />}

          {/* Primary Neon Lime Line */}
          <polyline
            fill="none"
            stroke="#DFFF00"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />

          {/* Interactive Data Nodes & X-Axis Labels */}
          {coords.map((pt, idx) => {
            const isHighlighted =
              hoveredIdx === idx || (hoveredIdx === null && idx === coords.length - 1);
            return (
              <g
                key={pt.label}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {isHighlighted && (
                  <line
                    x1={pt.x}
                    y1={padTop}
                    x2={pt.x}
                    y2={padTop + plotH}
                    stroke="#DFFF00"
                    strokeOpacity="0.25"
                    strokeWidth="1"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHighlighted ? 4.5 : 3}
                  fill={isHighlighted ? "#DFFF00" : "#080808"}
                  stroke="#DFFF00"
                  strokeWidth="2"
                />
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-zinc-400 font-mono text-[10px]"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
