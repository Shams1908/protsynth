"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

import { ProteinInfoPanel } from "@/components/protein/ProteinInfoPanel";
import { ResizableDivider } from "@/components/protein/ResizableDivider";
import { ProteinViewer } from "@/features/structure-viewer/ProteinViewer";
import type { ProteinCatalogItem } from "@/types/protsynth";

const MIN_LEFT_PERCENT = 28;
const MAX_LEFT_PERCENT = 72;

interface ProteinDetailLayoutProps {
  protein: ProteinCatalogItem;
  isFallbackRecord?: boolean;
  requestedId?: string;
}

/**
 * Two-panel Protein Detail Workstation with smooth mouse/touch draggable ResizableDivider.
 *
 * - Initial split: 50% Information Panel / 50% 3D Protein Viewer.
 * - Dragging left increases the 3D viewer width.
 * - Dragging right increases the information panel width.
 */
export function ProteinDetailLayout({
  protein,
  isFallbackRecord = false,
  requestedId,
}: ProteinDetailLayoutProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [leftWidthPercent, setLeftWidthPercent] = useState<number>(50);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const clampPercent = (value: number): number =>
    Math.min(MAX_LEFT_PERCENT, Math.max(MIN_LEFT_PERCENT, value));

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;

    const rawPercent = ((clientX - rect.left) / rect.width) * 100;
    setLeftWidthPercent(clampPercent(rawPercent));
  }, []);

  const handleDividerPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  useEffect(() => {
    if (!isDragging) return;

    const onPointerMove = (e: globalThis.PointerEvent) => {
      updateSplitFromClientX(e.clientX);
    };

    const onPointerUp = () => {
      setIsDragging(false);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [isDragging, updateSplitFromClientX]);

  return (
    <div
      ref={containerRef}
      className={`flex min-h-0 flex-1 flex-col bg-[#050505] lg:h-full lg:flex-row lg:overflow-hidden ${
        isDragging ? "cursor-col-resize select-none" : ""
      }`}
    >
      {/* LEFT PANEL — SCIENTIFIC PROTEIN INFORMATION */}
      <div
        data-testid="protein-info-pane"
        style={{ "--ps-left-split": `${leftWidthPercent}%` } as React.CSSProperties}
        className="w-full border-b border-[#1E2127] lg:h-full lg:w-[var(--ps-left-split)] lg:shrink-0 lg:overflow-hidden lg:border-b-0"
      >
        <ProteinInfoPanel
          protein={protein}
          isFallbackRecord={isFallbackRecord}
          requestedId={requestedId}
        />
      </div>

      {/* DRAGGABLE VERTICAL DIVIDER */}
      <ResizableDivider
        splitPercent={leftWidthPercent}
        minPercent={MIN_LEFT_PERCENT}
        maxPercent={MAX_LEFT_PERCENT}
        onPointerDown={handleDividerPointerDown}
        onStepChange={(delta) =>
          setLeftWidthPercent((prev) => clampPercent(prev + delta))
        }
        onResetSplit={() => setLeftWidthPercent(50)}
      />

      {/* RIGHT PANEL — REUSED 3D PROTEIN VIEWER */}
      <div
        data-testid="protein-viewer-pane"
        className="relative h-[480px] min-w-0 flex-1 bg-[#050505] lg:h-full lg:overflow-hidden"
      >
        <ProteinViewer
          protein={protein}
          navigateOnModelClick={false}
          showTopInfoChip={true}
        />
      </div>
    </div>
  );
}
