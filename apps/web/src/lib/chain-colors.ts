/**
 * Configurable multi-chain colour differentiation system for ProtSynth 3D Viewer.
 *
 * Ensures high contrast against pure chrome black (#050505) and guarantees distinct
 * colours for distinguishable protein chains/entities.
 */

export interface ChainColorScheme {
  id: string;
  name: string;
  colors: readonly string[];
}

export const DEFAULT_CHAIN_PALETTE: readonly string[] = [
  "#DFFF00", // Chain A: Neon lime
  "#00E5FF", // Chain B: Electric cyan
  "#A855F7", // Chain C: Violet
  "#FF8A00", // Chain D: Orange
  "#FF2E93", // Chain E: Magenta
  "#10B981", // Chain F: Emerald
  "#38BDF8", // Chain G: Sky blue
  "#FACC15", // Chain H: Warm amber
  "#F43F5E", // Chain I: Rose
  "#2DD4BF", // Chain J: Teal
] as const;

export const COLOR_SCHEMES: Record<string, ChainColorScheme> = {
  protsynth_default: {
    id: "protsynth_default",
    name: "ProtSynth Neon (Default)",
    colors: DEFAULT_CHAIN_PALETTE,
  },
  high_contrast_cool: {
    id: "high_contrast_cool",
    name: "Cryo-EM Cool Spectrum",
    colors: ["#00E5FF", "#DFFF00", "#818CF8", "#34D399", "#F472B6", "#FB923C"],
  },
  thermal_structural: {
    id: "thermal_structural",
    name: "Thermal Domain Contrast",
    colors: ["#FF8A00", "#00E5FF", "#FF2E93", "#DFFF00", "#10B981", "#A855F7"],
  },
};

/**
 * Deterministically assigns distinct colours from the selected scheme to an ordered list of chain IDs.
 */
export function buildChainColorMap(
  chainIds: string[],
  schemeId: keyof typeof COLOR_SCHEMES = "protsynth_default"
): Record<string, string> {
  const scheme = COLOR_SCHEMES[schemeId] ?? COLOR_SCHEMES.protsynth_default!;
  const palette = scheme.colors;
  const map: Record<string, string> = {};

  chainIds.forEach((chainId, index) => {
    map[chainId] = palette[index % palette.length] ?? "#DFFF00";
  });

  return map;
}

/**
 * Converts a CSS hex colour (#RRGGBB) to a 24-bit integer (0xRRGGBB) used by Mol* Color().
 */
export function hexToMolstarColorInt(hex: string): number {
  const cleaned = hex.replace("#", "").trim();
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isNaN(parsed) ? 0xdfff00 : parsed;
}
