"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";

import { ProteinInfoPanel } from "@/components/protein/ProteinInfoPanel";
import { ResizableDivider } from "@/components/protein/ResizableDivider";
import { mapBackendProteinToViewerTarget } from "@/features/proteins/api/protein-api";
import { ProteinViewer } from "@/features/structure-viewer/ProteinViewer";
import { useStructure } from "@/features/structures/hooks/useStructure";
import type { Protein } from "@/types/api";

const MIN_LEFT_PERCENT = 28;
const MAX_LEFT_PERCENT = 72;

interface ProteinDetailLayoutProps {
  protein: Protein;
  resolvedVia?: "direct_id" | "search_lookup" | "list_lookup" | null;
  initialStructureId?: string | null;
}

/**
 * Two-panel Protein Detail Workstation consuming a real backend `Protein` record
 * (`GET /api/v1/proteins/{id}`) and optional `Structure` metadata (`GET /api/v1/structures/{id}`),
 * paired with the draggable `ResizableDivider` and isolated Mol* 3D `ProteinViewer`.
 */
export function ProteinDetailLayout({
  protein,
  resolvedVia = null,
  initialStructureId = null,
}: ProteinDetailLayoutProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [leftWidthPercent, setLeftWidthPercent] = useState<number>(50);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const {
    structure,
    isLoading: isStructureLoading,
    error: structureError,
    fetchById: fetchStructureById,
  } = useStructure(initialStructureId);

  const viewerTarget = useMemo(
    () => mapBackendProteinToViewerTarget(protein, structure),
    [protein, structure]
  );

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
          resolvedVia={resolvedVia}
          activeStructure={structure}
          isStructureLoading={isStructureLoading}
          structureErrorMsg={structureError ? structureError.message : null}
          onLoadStructureById={(id) => void fetchStructureById(id)}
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
          protein={viewerTarget}
          structureUrl={structure?.structure_url ?? null}
          navigateOnModelClick={false}
          showTopInfoChip={true}
        />
      </div>
    </div>
  );
}
