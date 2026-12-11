"use client";

import type { KeyboardEvent, PointerEvent } from "react";

interface ResizableDividerProps {
  splitPercent: number;
  minPercent?: number;
  maxPercent?: number;
  onPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
  onStepChange: (deltaPercent: number) => void;
  onResetSplit: () => void;
}

/**
 * Draggable vertical workstation divider supporting mouse pointer drag, touch drag,
 * double-click reset to 50/50, and accessible keyboard arrow adjustments.
 */
export function ResizableDivider({
  splitPercent,
  minPercent = 26,
  maxPercent = 74,
  onPointerDown,
  onStepChange,
  onResetSplit,
}: ResizableDividerProps) {
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onStepChange(-3);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onStepChange(3);
    } else if (e.key === "Home" || e.key === "Enter") {
      e.preventDefault();
      onResetSplit();
    }
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize protein information and 3D viewer panels"
      aria-valuenow={Math.round(splitPercent)}
      aria-valuemin={minPercent}
      aria-valuemax={maxPercent}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={onResetSplit}
      onKeyDown={handleKeyDown}
      title="Drag left or right to resize panels (double-click to reset 50/50)"
      className="group relative z-30 hidden h-full w-2.5 shrink-0 cursor-col-resize touch-none select-none items-center justify-center bg-[#090909] transition-colors hover:bg-[#141612] focus:outline-none lg:flex"
    >
      {/* Continuous Vertical Metallic Hairline */}
      <div
        className="h-full w-px bg-[#24272E] transition-colors group-hover:bg-[#DFFF00]/70 group-focus:bg-[#DFFF00]"
        aria-hidden="true"
      />

      {/* Subtle Center Drag Handle Pill */}
      <div
        className="absolute flex h-12 w-3.5 flex-col items-center justify-center gap-1 rounded border border-[#2C3038] bg-[#121316] transition-all group-hover:border-[#DFFF00]/75 group-hover:shadow-lime-glow-sm"
        aria-hidden="true"
      >
        <span className="h-1 w-1 rounded-full bg-zinc-500 group-hover:bg-[#DFFF00]" />
        <span className="h-1 w-1 rounded-full bg-zinc-500 group-hover:bg-[#DFFF00]" />
        <span className="h-1 w-1 rounded-full bg-zinc-500 group-hover:bg-[#DFFF00]" />
      </div>
    </div>
  );
}
