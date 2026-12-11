/**
 * UI-layer types for ProtSynth frontend workstation views, molecular viewer,
 * metrics, trends, and mock chat interactions.
 *
 * NOTE: Shared backend OpenAPI contracts remain strictly in `src/types/api.ts`.
 */

import type { StructureType } from "@/types/api";

export type TrendTimeframe = "7D" | "30D" | "90D";

export interface DashboardMetric {
  id: string;
  label: string;
  value: string;
  delta: string;
  deltaPositive?: boolean;
  subtitle: string;
  isDemo: boolean;
}

export interface TrendDataPoint {
  label: string;
  analyzed: number;
  coverage: number;
}

export interface ProteinChainInfo {
  chainId: string;
  name: string;
  region: string;
  residueRange: string;
  residueCount: number;
  defaultColor: string;
  role: string;
}

export interface ProteinSecondaryStructure {
  type: "Helix" | "Sheet" | "Turn" | "Domain";
  label: string;
  range: string;
  chainId: string;
  notes: string;
}

export interface ProteinCatalogItem {
  id: string;
  pdbId: string;
  uniprotId: string;
  name: string;
  shortName: string;
  organism: string;
  molecularWeightKda: number;
  sequenceLength: number;
  resolutionAngstrom: number | null;
  experimentalMethod: string;
  structureType: StructureType;
  functionSummary: string;
  description: string;
  biologicalProcess: string[];
  catalyticOrBindingSites: {
    label: string;
    residues: string;
    chainId: string;
    description: string;
  }[];
  chains: ProteinChainInfo[];
  secondaryStructures: ProteinSecondaryStructure[];
  sequencePreview: string;
  tags: string[];
  interactionsCount: number;
  confidenceScore: number;
  lastUpdated: string;
}

export interface ProteinHoverInfo {
  proteinName: string;
  pdbId: string;
  organism: string;
  chainId: string;
  chainName: string;
  structuralRegion: string;
  residueLabel?: string;
  proteinFunction: string;
  color: string;
  x?: number;
  y?: number;
}

export interface AiInsightPreview {
  id: string;
  proteinId: string;
  pdbId: string;
  title: string;
  summary: string;
  confidence: number;
  category: "Binding Pocket" | "Allosteric Regulation" | "Construct Stability";
  isDemo: boolean;
}

export interface ChatStructurePreview {
  proteinId: string;
  pdbId: string;
  uniprotId: string;
  name: string;
  organism: string;
  highlightRegion: string;
  chainsLabel: string;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  isMockResponse?: boolean;
  structurePreview?: ChatStructurePreview;
  citations?: {
    source: string;
    identifier: string;
  }[];
}
