"use client";

/**
 * Dedicated Mol* structure viewer boundary.
 * Keeps coordinate rendering separate from metadata-fetching logic while accepting
 * validated `pdbId` and `structureUrl` props from `Structure` API responses.
 */

import { useCallback } from "react";

import { DEMO_PROTEIN_CATALOG, findProteinById } from "@/data/mock-proteins";
import {
  ProteinViewer,
  type CoordinatesLoader,
} from "@/features/structure-viewer/ProteinViewer";
import { apiClient } from "@/lib/api/client";
import { DEFAULT_CHAIN_PALETTE } from "@/lib/chain-colors";
import type { StructureType } from "@/types/api";
import type { ProteinCatalogItem } from "@/types/protsynth";

interface MolstarViewportProps {
  /** Persisted structure UUID; enables backend-mediated coordinate retrieval. */
  structureId?: string | null;
  pdbId?: string | null;
  structureUrl?: string | null;
  chainId?: string | null;
  resolution?: number | null;
  experimentalMethod?: string | null;
  structureType?: StructureType;
}

export function MolstarViewport({
  structureId = null,
  pdbId = null,
  structureUrl = null,
  chainId = null,
  resolution = null,
  experimentalMethod = null,
  structureType = "experimental",
}: MolstarViewportProps) {
  const catalogMatch = pdbId ? findProteinById(pdbId) : undefined;

  const target: ProteinCatalogItem = catalogMatch
    ? {
        ...catalogMatch,
        structureType,
        resolutionAngstrom: resolution ?? catalogMatch.resolutionAngstrom,
        experimentalMethod: experimentalMethod ?? catalogMatch.experimentalMethod,
      }
    : pdbId || structureUrl
      ? {
          id: pdbId ?? "live-structure",
          pdbId: pdbId ?? "STRUCT",
          uniprotId: "API Record",
          name: pdbId ? `Structure ${pdbId}` : "Persisted 3D Structure",
          shortName: pdbId ?? "Persisted Structure",
          organism: "Persisted API Structure",
          molecularWeightKda: 0,
          sequenceLength: 0,
          resolutionAngstrom: resolution,
          experimentalMethod: experimentalMethod ?? structureType.toUpperCase(),
          structureType,
          functionSummary: "Loaded from GET /api/v1/structures/{id}.",
          description: "Persisted structure metadata rendered in isolated Mol* viewport.",
          biologicalProcess: [],
          catalyticOrBindingSites: [],
          chains: (chainId ? chainId.split(/[,;/\s]+/).filter(Boolean) : ["A"]).map(
            (cid, idx) => ({
              chainId: cid,
              name: `Chain ${cid}`,
              region: "Structure Chain",
              residueRange: "—",
              residueCount: 0,
              defaultColor:
                DEFAULT_CHAIN_PALETTE[idx % DEFAULT_CHAIN_PALETTE.length] ?? "#DFFF00",
              role: "Structure subunit",
            })
          ),
          secondaryStructures: [],
          sequencePreview: "",
          tags: [structureType],
          interactionsCount: 0,
          confidenceScore: 1,
          lastUpdated: "",
        }
      : {
          ...DEMO_PROTEIN_CATALOG[0]!,
          structureType,
        };

  const loadCoordinates = useCallback<CoordinatesLoader>(async () => {
    if (!structureId) {
      throw new Error("No persisted structure is selected.");
    }
    const coordinates = await apiClient.getStructureCoordinates(structureId);
    return {
      pdbText: coordinates.coordinates,
      sourceLabel: `${coordinates.source} via ProtSynth API • ${coordinates.pdb_id}`,
    };
  }, [structureId]);

  return (
    <div className="h-[520px] w-full overflow-hidden rounded border border-[#24262B] bg-[#050505]">
      <ProteinViewer
        protein={target}
        loadCoordinates={structureId ? loadCoordinates : undefined}
        structureUrl={structureUrl}
        navigateOnModelClick={false}
      />
    </div>
  );
}
