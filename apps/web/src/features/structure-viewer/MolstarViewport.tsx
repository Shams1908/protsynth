"use client";

/**
 * Dedicated Mol* structure viewer boundary preserved for compatibility with `/structures`.
 * Delegates rendering to the isolated `ProteinViewer` inside `features/structure-viewer/`.
 */

import { DEMO_PROTEIN_CATALOG, findProteinById } from "@/data/mock-proteins";
import { ProteinViewer } from "@/features/structure-viewer/ProteinViewer";
import type { StructureType } from "@/types/api";

interface MolstarViewportProps {
  pdbId?: string | null;
  structureType?: StructureType;
}

export function MolstarViewport({
  pdbId = null,
  structureType = "experimental",
}: MolstarViewportProps) {
  const matched = (pdbId ? findProteinById(pdbId) : undefined) ?? DEMO_PROTEIN_CATALOG[0]!;
  const proteinWithOverride = {
    ...matched,
    structureType,
  };

  return (
    <div className="h-[540px] w-full overflow-hidden rounded border border-[#24262B] bg-[#050505]">
      <ProteinViewer protein={proteinWithOverride} navigateOnModelClick={false} />
    </div>
  );
}
