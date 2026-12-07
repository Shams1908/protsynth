"use client";

/**
 * Dedicated Mol* structure viewer boundary.
 *
 * All Mol* imports and WebGL canvas lifecycle management must remain isolated
 * inside `features/structure-viewer/` rather than coupled to unrelated components.
 */

interface MolstarViewportProps {
  pdbId?: string | null;
  structureType?: "experimental" | "predicted" | "unknown";
}

export function MolstarViewport({
  pdbId = null,
  structureType = "unknown",
}: MolstarViewportProps) {
  return (
    <div className="flex h-80 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-950/5 p-6 text-center">
      <p className="text-sm font-semibold text-slate-900">Mol* 3D Structure Viewport Boundary</p>
      <p className="mt-1 max-w-md text-xs text-slate-600">
        {pdbId
          ? `Ready to load ${structureType} structure ${pdbId} via Mol* plugin.`
          : "Select an experimental (RCSB PDB) or predicted (AlphaFold DB) structure to initialize the Mol* canvas."}
      </p>
      <span className="mt-3 rounded bg-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-700">
        structure_type: {structureType}
      </span>
    </div>
  );
}
