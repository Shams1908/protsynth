"use client";

/**
 * Isolated Mol* 3D Molecular Visualization Component (`features/structure-viewer/`).
 *
 * Capabilities:
 * - Pure chrome-black (#050505) spatial atmosphere with floating 3D structure.
 * - Powered by Mol* (`PluginContext` headless Canvas3D) with automatic resilient 3D fallback
 *   when WebGL is unavailable (e.g., headless CI/tests).
 * - Loads real RCSB PDB coordinate files when online, with deterministic multi-chain PDB
 *   coordinate fallback so offline/sandboxed sessions always render real peptide coordinates.
 * - Multi-chain neon colour palette (Lime, Cyan, Violet, Orange, Magenta, Emerald, etc.).
 * - Dynamic synchronized chain legend, individual chain visibility toggles, and scheme reset.
 * - Continuous slow spin that pauses automatically upon user pointer/wheel interaction.
 * - Hover tooltip displaying protein name, PDB ID, organism, chain ID, structural region, and function.
 * - Upper-right camera controls (Auto-rotate, Zoom In, Zoom Out, Reset Camera, Fullscreen).
 * - Clickable model & header info card navigating to the protein detail page when configured.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Sparkles } from "lucide-react";

import { generateFallbackPdbData } from "@/features/structure-viewer/demo-pdb-structures";
import {
  mountFallback3DRibbonScene,
  type FallbackSceneController,
} from "@/features/structure-viewer/fallback-ribbon-engine";
import { ProteinInfoTooltip } from "@/features/structure-viewer/ProteinInfoTooltip";
import {
  ProteinLegend,
  type LoadedChainLegendItem,
} from "@/features/structure-viewer/ProteinLegend";
import { ViewerControls } from "@/features/structure-viewer/ViewerControls";
import {
  buildChainColorMap,
  COLOR_SCHEMES,
  hexToMolstarColorInt,
} from "@/lib/chain-colors";
import type { StructureType } from "@/types/api";
import type { ProteinCatalogItem, ProteinChainInfo, ProteinHoverInfo } from "@/types/protsynth";

/**
 * Minimal, factual metadata required to render a structure.
 *
 * `ProteinCatalogItem` (the richer catalog type) remains accepted, but persisted
 * structures construct this from backend records only — never by fabricating
 * catalog fields.
 */
export interface ViewerProteinMetadata {
  id: string;
  pdbId: string;
  name: string;
  shortName: string;
  organism: string;
  experimentalMethod: string;
  resolutionAngstrom: number | null;
  structureType: StructureType;
  functionSummary: string;
  chains: ProteinChainInfo[];
}

export interface ViewerCoordinates {
  pdbText: string;
  sourceLabel: string;
}

/** Backend-mediated coordinate source (e.g. `GET /structures/{id}/coordinates`). */
export type CoordinatesLoader = (
  protein: ViewerProteinMetadata | ProteinCatalogItem
) => Promise<ViewerCoordinates>;

/**
 * Demo-only coordinate source.
 *
 * Synthetic coordinates are explicitly labelled and are never presented as a
 * persisted scientific structure. Real structures supply their own loader that
 * retrieves coordinates through the ProtSynth API.
 */
const demoCoordinatesLoader: CoordinatesLoader = async (protein) => ({
  pdbText: generateFallbackPdbData(protein.pdbId, protein.chains),
  sourceLabel: `Demo coordinates — synthetic, not a persisted structure (${protein.pdbId})`,
});

export interface ProteinViewerProps {
  protein: ViewerProteinMetadata | ProteinCatalogItem;
  /**
   * Backend/loader-mediated coordinate source. When omitted the component renders
   * clearly-labelled bundled demo coordinates — it never fetches RCSB directly.
   */
  loadCoordinates?: CoordinatesLoader;
  /** Retained for prop compatibility; live coordinates must come from `loadCoordinates`. */
  structureUrl?: string | null;
  navigateOnModelClick?: boolean;
  showTopInfoChip?: boolean;
  className?: string;
}

interface MolstarChainRefs {
  chainId: string;
  componentRef: string;
  reprRef: string;
}

export function ProteinViewer({
  protein,
  loadCoordinates,
  navigateOnModelClick = false,
  showTopInfoChip = true,
  className = "",
}: ProteinViewerProps) {
  const router = useRouter();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  // Active colour scheme & chain state
  const [activeSchemeId, setActiveSchemeId] = useState<string>("protsynth_default");
  const [detectedChainIds, setDetectedChainIds] = useState<string[]>(() =>
    protein.chains.map((c) => c.chainId)
  );
  const [chainVisibility, setChainVisibility] = useState<Record<string, boolean>>({});
  const [isAutoRotating, setIsAutoRotating] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isLoadingStructure, setIsLoadingStructure] = useState<boolean>(true);
  const [structureSourceLabel, setStructureSourceLabel] = useState<string>("Initializing 3D Engine");
  const [coordinateError, setCoordinateError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState<number>(0);
  const [hoverInfo, setHoverInfo] = useState<ProteinHoverInfo | null>(null);
  const [isRegionHovered, setIsRegionHovered] = useState<boolean>(false);

  // Refs for imperative Mol* or Fallback controllers
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const molstarPluginRef = useRef<any | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const structureSelectorRef = useRef<any | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setSubtreeVisibilityRef = useRef<((state: any, root: string, isHidden: boolean) => void) | null>(null);
  const chainRefsMapRef = useRef<Record<string, MolstarChainRefs>>({});
  const fallbackControllerRef = useRef<FallbackSceneController | null>(null);
  const navigateOnClickRef = useRef<boolean>(navigateOnModelClick);
  const proteinRef = useRef<ViewerProteinMetadata | ProteinCatalogItem>(protein);
  const loadCoordinatesRef = useRef<CoordinatesLoader>(
    loadCoordinates ?? demoCoordinatesLoader
  );

  useEffect(() => {
    navigateOnClickRef.current = navigateOnModelClick;
  }, [navigateOnModelClick]);

  useEffect(() => {
    proteinRef.current = protein;
  }, [protein]);

  useEffect(() => {
    loadCoordinatesRef.current = loadCoordinates ?? demoCoordinatesLoader;
  }, [loadCoordinates]);

  // Reset chain list & visibility when target protein changes
  useEffect(() => {
    const initialIds = protein.chains.map((c) => c.chainId);
    setDetectedChainIds(initialIds);
    const vis: Record<string, boolean> = {};
    for (const id of initialIds) {
      vis[id] = true;
    }
    setChainVisibility(vis);
    setHoverInfo(null);
  }, [protein]);

  // Compute deterministic colour assignment for all detected chains
  const chainColorMap = useMemo(
    () =>
      buildChainColorMap(
        detectedChainIds,
        activeSchemeId as keyof typeof COLOR_SCHEMES
      ),
    [detectedChainIds, activeSchemeId]
  );

  const chainColorMapRef = useRef<Record<string, string>>(chainColorMap);
  useEffect(() => {
    chainColorMapRef.current = chainColorMap;
  }, [chainColorMap]);

  // Build synchronized legend entries
  const legendItems: LoadedChainLegendItem[] = useMemo(() => {
    return detectedChainIds.map((cid) => {
      const meta = protein.chains.find((c) => c.chainId === cid);
      return {
        chainId: cid,
        label: meta?.name ?? `Polypeptide Subunit ${cid}`,
        region: meta?.region ?? "Macromolecular Polymer Domain",
        color: chainColorMap[cid] ?? "#DFFF00",
        visible: chainVisibility[cid] !== false,
      };
    });
  }, [detectedChainIds, protein.chains, chainColorMap, chainVisibility]);

  const handleNavigateToDetail = useCallback(() => {
    router.push(`/protein/${encodeURIComponent(proteinRef.current.id)}`);
  }, [router]);

  const buildHoverPayload = useCallback(
    (chainId: string, residueLabel?: string): ProteinHoverInfo => {
      const currentProtein = proteinRef.current;
      const chainMeta = currentProtein.chains.find((c) => c.chainId === chainId);
      const color = chainColorMapRef.current[chainId] ?? "#DFFF00";
      return {
        proteinName: currentProtein.name,
        pdbId: currentProtein.pdbId,
        organism: currentProtein.organism,
        chainId,
        chainName: chainMeta?.name ?? `Subunit ${chainId}`,
        structuralRegion: chainMeta?.region ?? "Tertiary Fold Region",
        residueLabel,
        proteinFunction: currentProtein.functionSummary,
        color,
      };
    },
    []
  );

  // Sync fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      molstarPluginRef.current?.handleResize?.();
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Apply spin/auto-rotate updates to Mol* or Fallback engine
  const syncSpinState = useCallback((spinEnabled: boolean) => {
    const plugin = molstarPluginRef.current;
    if (plugin?.canvas3d) {
      plugin.canvas3d.setProps({
        trackball: {
          ...plugin.canvas3d.props.trackball,
          animate: spinEnabled
            ? { name: "spin", params: { speed: 0.22 } }
            : { name: "off", params: {} },
        },
      });
    }
    fallbackControllerRef.current?.setAutoRotate(spinEnabled);
  }, []);

  useEffect(() => {
    syncSpinState(isAutoRotating);
  }, [isAutoRotating, syncSpinState]);

  const pauseAutoRotateOnInteract = useCallback(() => {
    setIsAutoRotating((prev) => {
      if (!prev) return prev;
      return false;
    });
  }, []);

  // Initialize Mol* headless Canvas3D & load target PDB coordinates
  useEffect(() => {
    const hostEl = canvasHostRef.current;
    if (!hostEl) return;

    let cancelled = false;
    setIsLoadingStructure(true);
    setCoordinateError(null);

    const loadCoordinateData = async (): Promise<ViewerCoordinates | null> => {
      try {
        const loaded = await loadCoordinatesRef.current(proteinRef.current);
        if (!loaded.pdbText || !loaded.pdbText.includes("ATOM  ")) {
          setCoordinateError(
            "No valid structure coordinates were returned for this structure."
          );
          return null;
        }
        return loaded;
      } catch (err) {
        setCoordinateError(
          err instanceof Error ? err.message : "Unable to load structure coordinates."
        );
        return null;
      }
    };

    const bootMolstarOrFallback = async () => {
      const loaded = await loadCoordinateData();
      if (cancelled) return;
      if (!loaded) {
        setIsLoadingStructure(false);
        return;
      }

      const pdbText = loaded.pdbText;
      const sourceLabel = loaded.sourceLabel;

      // Clean up any previous renderer
      if (molstarPluginRef.current) {
        try {
          molstarPluginRef.current.dispose();
        } catch {
          // ignore disposal errors
        }
        molstarPluginRef.current = null;
      }
      if (fallbackControllerRef.current) {
        fallbackControllerRef.current.dispose();
        fallbackControllerRef.current = null;
      }
      chainRefsMapRef.current = {};
      structureSelectorRef.current = null;
      hostEl.innerHTML = "";

      // Check WebGL availability first
      const probeCanvas = document.createElement("canvas");
      const hasWebGl = Boolean(
        probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl")
      );

      if (hasWebGl) {
        try {
          const [
            { PluginContext },
            { DefaultPluginSpec },
            { Color },
            { MolScriptBuilder: MS },
            { StructureElement, StructureProperties },
            { setSubtreeVisibility },
          ] = await Promise.all([
            import("molstar/lib/mol-plugin/context"),
            import("molstar/lib/mol-plugin/spec"),
            import("molstar/lib/mol-util/color"),
            import("molstar/lib/mol-script/language/builder"),
            import("molstar/lib/mol-model/structure"),
            import("molstar/lib/mol-plugin/behavior/static/state"),
          ]);

          if (cancelled) return;

          const spec = DefaultPluginSpec();
          spec.canvas3d = {
            ...spec.canvas3d,
            transparentBackground: false,
            renderer: {
              ...spec.canvas3d?.renderer,
              backgroundColor: Color(0x050505),
            },
            trackball: {
              ...spec.canvas3d?.trackball,
              animate: { name: "spin", params: { speed: 0.22 } },
            },
          };

          const plugin = new PluginContext(spec);
          await plugin.init();

          if (cancelled) {
            plugin.dispose();
            return;
          }

          const mounted = plugin.mount(hostEl);
          if (!mounted || !plugin.canvas3d) {
            plugin.dispose();
            throw new Error("Mol* Canvas3D failed to mount");
          }

          // Enforce pure chrome-black renderer settings
          plugin.canvas3d.setProps({
            renderer: {
              ...plugin.canvas3d.props.renderer,
              backgroundColor: Color(0x050505),
            },
            cameraFog: { name: "on", params: { intensity: 38 } },
            trackball: {
              ...plugin.canvas3d.props.trackball,
              animate: { name: "spin", params: { speed: 0.22 } },
            },
          });

          molstarPluginRef.current = plugin;

          // Load PDB coordinates into Mol* state tree
          const rawData = await plugin.builders.data.rawData(
            { data: pdbText, label: `${protein.pdbId} Coordinates` },
            { state: { isGhost: true } }
          );
          const trajectory = await plugin.builders.structure.parseTrajectory(rawData, "pdb");
          const model = await plugin.builders.structure.createModel(trajectory);
          const structure = await plugin.builders.structure.createStructure(model);
          structureSelectorRef.current = structure;

          // Extract distinct chain IDs directly from loaded structure units
          const structData = structure.cell?.obj?.data;
          const discoveredChains: string[] = [];
          if (structData) {
            const seen = new Set<string>();
            for (const unit of structData.units) {
              const loc = StructureElement.Location.create(
                structData,
                unit,
                unit.elements[0]
              );
              const asym =
                StructureProperties.chain.auth_asym_id(loc) ||
                StructureProperties.chain.label_asym_id(loc);
              if (asym && !seen.has(asym)) {
                seen.add(asym);
                discoveredChains.push(asym);
              }
            }
          }

          const effectiveChains =
            discoveredChains.length > 0
              ? discoveredChains
              : protein.chains.map((c) => c.chainId);

          if (!cancelled) {
            setDetectedChainIds(effectiveChains);
            const nextVis: Record<string, boolean> = {};
            effectiveChains.forEach((id) => {
              nextVis[id] = true;
            });
            setChainVisibility(nextVis);
          }

          const initialColors = buildChainColorMap(
            effectiveChains,
            activeSchemeId as keyof typeof COLOR_SCHEMES
          );

          // Create an isolated cartoon component per chain with its distinct neon colour
          const newChainRefs: Record<string, MolstarChainRefs> = {};

          for (const cid of effectiveChains) {
            const expr = MS.struct.generator.atomGroups({
              "chain-test": MS.core.rel.eq([
                MS.struct.atomProperty.macromolecular.auth_asym_id(),
                cid,
              ]),
            });

            const comp = await plugin.builders.structure.tryCreateComponentFromExpression(
              structure,
              expr,
              `chain-${cid}`,
              { label: `Chain ${cid}` }
            );

            if (comp) {
              const hexColor = initialColors[cid] ?? "#DFFF00";
              const repr = await plugin.builders.structure.representation.addRepresentation(
                comp,
                {
                  type: "cartoon",
                  color: "uniform",
                  colorParams: { value: Color(hexToMolstarColorInt(hexColor)) },
                }
              );

              newChainRefs[cid] = {
                chainId: cid,
                componentRef: comp.ref,
                reprRef: repr.ref,
              };
            }
          }

          // Also render non-polymer ligands (e.g., heme / ions) subtly if present
          const ligandComp = await plugin.builders.structure.tryCreateComponentStatic(
            structure,
            "ligand",
            { label: "Ligands" }
          );
          if (ligandComp) {
            await plugin.builders.structure.representation.addRepresentation(ligandComp, {
              type: "ball-and-stick",
              color: "element-symbol",
            });
          }

          chainRefsMapRef.current = newChainRefs;
          setSubtreeVisibilityRef.current = setSubtreeVisibility;

          plugin.canvas3d.requestCameraReset({ durationMs: 250 });

          // Subscribe to Mol* hover events for residue/chain structural tooltips
          plugin.behaviors.interaction.hover.subscribe(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (ev: any) => {
              if (cancelled) return;
              const loci = ev?.current?.loci;
              if (loci && StructureElement.Loci.is(loci) && !StructureElement.Loci.isEmpty(loci)) {
                const loc = StructureElement.Loci.getFirstLocation(loci);
                if (loc) {
                  const cid =
                    StructureProperties.chain.auth_asym_id(loc) ||
                    StructureProperties.chain.label_asym_id(loc) ||
                    effectiveChains[0] ||
                    "A";
                  const compId = StructureProperties.atom.label_comp_id(loc);
                  const seqId = StructureProperties.residue.auth_seq_id(loc);
                  const resLabel = compId && seqId ? `${compId} ${seqId}` : undefined;
                  setHoverInfo(buildHoverPayload(cid, resLabel));
                  return;
                }
              }
              setHoverInfo(null);
            }
          );

          // Subscribe to Mol* click events for navigating to protein detail page
          plugin.behaviors.interaction.click.subscribe(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (ev: any) => {
              if (cancelled || !navigateOnClickRef.current) return;
              const loci = ev?.current?.loci;
              if (loci && StructureElement.Loci.is(loci) && !StructureElement.Loci.isEmpty(loci)) {
                handleNavigateToDetail();
              }
            }
          );

          // Pause spin when user drags
          plugin.behaviors.interaction.drag.subscribe(() => {
            if (!cancelled) {
              pauseAutoRotateOnInteract();
            }
          });

          if (!cancelled) {
            setIsAutoRotating(true);
            setStructureSourceLabel(sourceLabel);
            setIsLoadingStructure(false);
          }
          return;
        } catch {
          // Fall through seamlessly to pure 3D ribbon canvas engine
        }
      }

      // Resilient 3D Ribbon Fallback Engine (works in headless tests & restricted WebGL contexts)
      const fallbackChains = protein.chains.map((c) => c.chainId);
      const initialFallbackColors = buildChainColorMap(
        fallbackChains,
        activeSchemeId as keyof typeof COLOR_SCHEMES
      );

      const fallbackCtrl = mountFallback3DRibbonScene(
        hostEl,
        pdbText,
        protein.chains,
        initialFallbackColors,
        (pick) => {
          if (cancelled) return;
          if (pick) {
            setHoverInfo(buildHoverPayload(pick.chainId, `${pick.resName} ${pick.resSeq}`));
          } else {
            setHoverInfo(null);
          }
        },
        () => {
          if (!cancelled && navigateOnClickRef.current) {
            handleNavigateToDetail();
          }
        },
        () => {
          if (!cancelled) {
            pauseAutoRotateOnInteract();
          }
        }
      );

      fallbackControllerRef.current = fallbackCtrl;
      if (!cancelled) {
        setIsAutoRotating(true);
        setStructureSourceLabel(sourceLabel);
        setIsLoadingStructure(false);
      }
    };

    void bootMolstarOrFallback();

    return () => {
      cancelled = true;
      if (molstarPluginRef.current) {
        try {
          molstarPluginRef.current.dispose();
        } catch {
          // ignore
        }
        molstarPluginRef.current = null;
      }
      if (fallbackControllerRef.current) {
        fallbackControllerRef.current.dispose();
        fallbackControllerRef.current = null;
      }
    };
    // We intentionally re-initialize when target identity changes or the researcher retries.
    // Colour scheme updates run in place below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [protein.id, protein.pdbId, loadAttempt]);

  // Apply colour scheme updates dynamically without reloading the entire PDB trajectory
  useEffect(() => {
    fallbackControllerRef.current?.setChainColors(chainColorMap);

    const updateMolstarColors = async () => {
      const plugin = molstarPluginRef.current;
      const structure = structureSelectorRef.current;
      const refs = chainRefsMapRef.current;
      if (!plugin || !structure || Object.keys(refs).length === 0) return;

      try {
        const [{ Color }, { createStructureRepresentationParams }] = await Promise.all([
          import("molstar/lib/mol-util/color"),
          import("molstar/lib/mol-plugin-state/helpers/structure-representation-params"),
        ]);

        const update = plugin.build();
        for (const [cid, refInfo] of Object.entries(refs)) {
          const hex = chainColorMap[cid] ?? "#DFFF00";
          const structObj = structure.cell?.obj?.data;
          const nextParams = createStructureRepresentationParams(plugin, structObj, {
            type: "cartoon",
            color: "uniform",
            colorParams: { value: Color(hexToMolstarColorInt(hex)) },
          });
          update.to(refInfo.reprRef).update(nextParams);
        }
        await plugin.runTask(plugin.state.data.updateTree(update));
      } catch {
        // Ignore transient update errors during rapid teardown
      }
    };

    void updateMolstarColors();
  }, [chainColorMap]);

  // Toggle individual chain visibility
  const handleToggleChainVisibility = useCallback((chainId: string) => {
    setChainVisibility((prev) => {
      const currentlyVisible = prev[chainId] !== false;
      const nextVisible = !currentlyVisible;
      const nextMap = { ...prev, [chainId]: nextVisible };

      const plugin = molstarPluginRef.current;
      const refInfo = chainRefsMapRef.current[chainId];
      if (plugin && refInfo && setSubtreeVisibilityRef.current) {
        setSubtreeVisibilityRef.current(
          plugin.state.data,
          refInfo.componentRef,
          !nextVisible // Mol* third argument is `isHidden`
        );
      }

      fallbackControllerRef.current?.setChainVisibility(nextMap);
      return nextMap;
    });
  }, []);

  const handleShowAllChains = useCallback(() => {
    const nextMap: Record<string, boolean> = {};
    const plugin = molstarPluginRef.current;

    for (const cid of detectedChainIds) {
      nextMap[cid] = true;
      const refInfo = chainRefsMapRef.current[cid];
      if (plugin && refInfo && setSubtreeVisibilityRef.current) {
        setSubtreeVisibilityRef.current(
          plugin.state.data,
          refInfo.componentRef,
          false
        );
      }
    }

    fallbackControllerRef.current?.setChainVisibility(nextMap);
    setChainVisibility(nextMap);
  }, [detectedChainIds]);

  const handleRestoreDefaultColors = useCallback(() => {
    setActiveSchemeId("protsynth_default");
  }, []);

  // Camera controls
  const handleResetCamera = useCallback(() => {
    const plugin = molstarPluginRef.current;
    if (plugin?.canvas3d) {
      plugin.canvas3d.requestCameraReset({ durationMs: 300 });
    }
    fallbackControllerRef.current?.resetCamera();
  }, []);

  const handleZoom = useCallback(
    (zoomIn: boolean) => {
      pauseAutoRotateOnInteract();
      const plugin = molstarPluginRef.current;
      if (plugin?.canvas3d?.camera) {
        const snap = plugin.canvas3d.camera.getSnapshot();
        const pos = snap.position;
        const target = snap.target;
        const factor = zoomIn ? 0.82 : 1.22;
        const dx = (pos[0] - target[0]) * factor;
        const dy = (pos[1] - target[1]) * factor;
        const dz = (pos[2] - target[2]) * factor;
        const nextRadius = Math.max(2, snap.radius * factor);

        plugin.canvas3d.camera.setState(
          {
            ...snap,
            position: [target[0] + dx, target[1] + dy, target[2] + dz],
            radius: nextRadius,
          },
          180
        );
        plugin.canvas3d.requestDraw();
      }
      fallbackControllerRef.current?.zoomBy(zoomIn ? 1.18 : 0.84);
    },
    [pauseAutoRotateOnInteract]
  );

  const handleToggleFullscreen = useCallback(async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen API blocked or unsupported in environment
    }
  }, []);

  // Fallback general hover tooltip when hovering the info header chip
  const effectiveTooltipInfo: ProteinHoverInfo | null = useMemo(() => {
    if (hoverInfo) return hoverInfo;
    if (isRegionHovered) {
      const primaryChain = protein.chains[0]?.chainId ?? "A";
      return buildHoverPayload(primaryChain);
    }
    return null;
  }, [hoverInfo, isRegionHovered, protein.chains, buildHoverPayload]);

  return (
    <section
      ref={wrapperRef}
      aria-label={`3D Molecular Structure Viewer for ${protein.name}`}
      className={`relative flex h-full min-h-[420px] w-full select-none flex-col overflow-hidden bg-[#050505] ${className}`}
      onWheel={() => pauseAutoRotateOnInteract()}
    >
      {/* Subtle Pure Chrome-Black Spatial Atmosphere (No Card Background) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 52% 48%, rgba(223, 255, 0, 0.04) 0%, rgba(0, 229, 255, 0.02) 28%, rgba(5, 5, 5, 0) 68%)",
        }}
        aria-hidden="true"
      />

      {/* WebGL / 3D Canvas Mount Host */}
      <div
        ref={canvasHostRef}
        data-testid="protein-viewer-canvas-host"
        onPointerDown={() => pauseAutoRotateOnInteract()}
        className="relative h-full w-full flex-1"
      />

      {/* Loading Indicator Overlay */}
      {isLoadingStructure && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#050505]/75 backdrop-blur-sm">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#262930] border-t-[#DFFF00]" />
          <p className="mt-3 font-mono text-xs uppercase tracking-widest text-zinc-400">
            Loading {protein.pdbId} Coordinates...
          </p>
        </div>
      )}

      {/* Coordinate Load Error — never silently substituted with synthetic data */}
      {coordinateError && !isLoadingStructure && (
        <div
          role="alert"
          className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#050505]/90 px-6 text-center"
        >
          <p className="font-mono text-[11px] uppercase tracking-widest text-rose-300">
            Structure coordinates unavailable
          </p>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-zinc-400">{coordinateError}</p>
          <button
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            className="mt-4 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Top-Left Target Floating Identity Chip (Clickable -> Detail Page) */}
      {showTopInfoChip && (
        <div
          className="pointer-events-auto absolute left-4 top-4 z-20 max-w-xs"
          onMouseEnter={() => setIsRegionHovered(true)}
          onMouseLeave={() => setIsRegionHovered(false)}
        >
          {navigateOnModelClick ? (
            <button
              type="button"
              onClick={handleNavigateToDetail}
              className="group flex flex-col rounded border border-[#23262C]/90 bg-[#0A0A0A]/80 px-3.5 py-2.5 text-left backdrop-blur-md transition-all hover:border-[#DFFF00]/55 hover:bg-[#111215]"
            >
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#DFFF00]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DFFF00]">
                  {protein.pdbId}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  {protein.experimentalMethod}
                </span>
                <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-zinc-500 transition-colors group-hover:text-[#DFFF00]" />
              </div>
              <span className="mt-1 text-xs font-semibold text-zinc-100 group-hover:text-white">
                {protein.shortName}
              </span>
              <span className="font-mono text-[10px] text-zinc-500">
                {protein.organism} • Click to inspect target
              </span>
            </button>
          ) : (
            <div className="flex flex-col rounded border border-[#23262C]/90 bg-[#0A0A0A]/80 px-3.5 py-2 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#DFFF00]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DFFF00]">
                  {protein.pdbId}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  {protein.resolutionAngstrom ? `${protein.resolutionAngstrom} Å` : "3D Model"}
                </span>
              </div>
              <span className="mt-1 text-xs font-semibold text-zinc-100">
                {protein.shortName}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Upper-Right Minimal Camera Controls */}
      <div className="pointer-events-none absolute right-4 top-4 z-20">
        <ViewerControls
          isFullscreen={isFullscreen}
          isAutoRotating={isAutoRotating}
          onToggleFullscreen={handleToggleFullscreen}
          onResetCamera={handleResetCamera}
          onZoomIn={() => handleZoom(true)}
          onZoomOut={() => handleZoom(false)}
          onToggleAutoRotate={() => setIsAutoRotating((prev) => !prev)}
        />
      </div>

      {/* Hover Structural Information Tooltip (Top-Left below header chip or Bottom-Left) */}
      {effectiveTooltipInfo && (
        <div className="pointer-events-none absolute left-4 top-24 z-30">
          <ProteinInfoTooltip info={effectiveTooltipInfo} chains={legendItems} />
        </div>
      )}

      {/* Bottom-Right Dynamic Chain Legend & Source Provenance */}
      <div className="pointer-events-none absolute bottom-4 right-4 z-20 flex flex-col items-end gap-2">
        <ProteinLegend
          chains={legendItems}
          activeSchemeId={activeSchemeId}
          onToggleChainVisibility={handleToggleChainVisibility}
          onShowAllChains={handleShowAllChains}
          onSelectColorScheme={(schemeId) => setActiveSchemeId(schemeId)}
          onRestoreDefaultColors={handleRestoreDefaultColors}
        />

        <div className="flex items-center gap-1.5 rounded border border-[#1E2025] bg-[#080808]/85 px-2.5 py-1 font-mono text-[10px] text-zinc-500 backdrop-blur-sm">
          <Sparkles className="h-2.5 w-2.5 text-[#DFFF00]" aria-hidden="true" />
          <span>{structureSourceLabel}</span>
        </div>
      </div>
    </section>
  );
}
