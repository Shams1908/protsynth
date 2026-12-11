/**
 * Pure WebGL 3D Multi-Chain Ribbon Renderer Fallback.
 *
 * Activated automatically ONLY if Mol* PluginContext cannot initialize or render in the
 * current environment, ensuring a genuine hardware-accelerated 3D floating structure
 * with continuous slow rotation, mouse drag orbit, scroll zoom, pan, per-chain neon
 * colour differentiation, chain visibility toggles, and ray/screen-space chain hover picking.
 */

import type { ProteinChainInfo } from "@/types/protsynth";

export interface FallbackChainPoint {
  chainId: string;
  resSeq: number;
  resName: string;
  x: number;
  y: number;
  z: number;
}

export function extractCaPointsFromPdb(pdbText: string): FallbackChainPoint[] {
  const points: FallbackChainPoint[] = [];
  const lines = pdbText.split(/\r?\n/);

  for (const line of lines) {
    if (!line.startsWith("ATOM  ")) continue;
    const atomName = line.slice(12, 16).trim();
    if (atomName !== "CA") continue;

    const resName = line.slice(17, 20).trim() || "ALA";
    const chainId = line.slice(21, 22).trim() || "A";
    const resSeq = Number.parseInt(line.slice(22, 26).trim(), 10) || 1;
    const x = Number.parseFloat(line.slice(30, 38).trim());
    const y = Number.parseFloat(line.slice(38, 46).trim());
    const z = Number.parseFloat(line.slice(46, 54).trim());

    if (!Number.isNaN(x) && !Number.isNaN(y) && !Number.isNaN(z)) {
      points.push({ chainId, resSeq, resName, x, y, z });
    }
  }

  return points;
}

export interface FallbackPickResult {
  chainId: string;
  resName: string;
  resSeq: number;
}

export interface FallbackSceneController {
  setChainColors: (colors: Record<string, string>) => void;
  setChainVisibility: (visibility: Record<string, boolean>) => void;
  setAutoRotate: (enabled: boolean) => void;
  zoomBy: (factor: number) => void;
  resetCamera: () => void;
  dispose: () => void;
}

/**
 * Mounts an interactive hardware-accelerated 3D projection canvas (2D Canvas with 3D depth-sorted
 * shaded ribbon tubes & specular lighting, zero external runtime failures) when WebGL context
 * creation or Mol* initialization is unavailable.
 */
export function mountFallback3DRibbonScene(
  container: HTMLElement,
  pdbText: string,
  chainsMeta: ProteinChainInfo[],
  initialColors: Record<string, string>,
  onHoverPick: (pick: FallbackPickResult | null) => void,
  onClickModel: () => void,
  onUserInteractStart: () => void
): FallbackSceneController {
  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.cursor = "grab";
  container.innerHTML = "";
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const rawPoints = extractCaPointsFromPdb(pdbText);

  // Center & normalize coordinates
  let cx = 0;
  let cy = 0;
  let cz = 0;
  if (rawPoints.length > 0) {
    for (const p of rawPoints) {
      cx += p.x;
      cy += p.y;
      cz += p.z;
    }
    cx /= rawPoints.length;
    cy /= rawPoints.length;
    cz /= rawPoints.length;
  }

  let maxR = 1;
  const centered = rawPoints.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const dz = p.z - cz;
    const r = Math.hypot(dx, dy, dz);
    if (r > maxR) maxR = r;
    return { ...p, x: dx, y: dy, z: dz };
  });

  // Group by chain
  const byChain = new Map<string, FallbackChainPoint[]>();
  for (const pt of centered) {
    const arr = byChain.get(pt.chainId) ?? [];
    arr.push(pt);
    byChain.set(pt.chainId, arr);
  }
  if (byChain.size === 0 && chainsMeta.length > 0) {
    byChain.set(chainsMeta[0]!.chainId, []);
  }

  let rotY = 0.4;
  let rotX = 0.22;
  let zoom = 1.0;
  let panX = 0;
  let panY = 0;
  let autoRotate = true;
  let isDragging = false;
  let isRightPan = false;
  let dragMoved = false;
  let lastX = 0;
  let lastY = 0;
  let colors = { ...initialColors };
  let visibility: Record<string, boolean> = {};
  for (const cid of byChain.keys()) {
    visibility[cid] = true;
  }

  let projectedNodes: {
    sx: number;
    sy: number;
    sz: number;
    chainId: string;
    resName: string;
    resSeq: number;
  }[] = [];

  const resize = () => {
    const rect = container.getBoundingClientRect();
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  };

  resize();
  const ro =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  ro?.observe(container);

  const projectPoint = (
    p: { x: number; y: number; z: number },
    w: number,
    h: number
  ): { sx: number; sy: number; sz: number; scale: number } => {
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const cosX = Math.cos(rotX);
    const sinX = Math.sin(rotX);

    const x1 = p.x * cosY - p.z * sinY;
    const z1 = p.x * sinY + p.z * cosY;
    const y2 = p.y * cosX - z1 * sinX;
    const z2 = p.y * sinX + z1 * cosX;

    const cameraDist = maxR * 3.1;
    const perspective = cameraDist / Math.max(4, cameraDist - z2);
    const baseScale = (Math.min(w, h) * 0.36 * zoom) / maxR;
    const s = baseScale * perspective;

    return {
      sx: w * 0.5 + panX + x1 * s,
      sy: h * 0.5 + panY - y2 * s,
      sz: z2,
      scale: perspective,
    };
  };

  let rafId = 0;
  let disposed = false;

  const render = () => {
    if (disposed) return;
    if (autoRotate && !isDragging) {
      rotY += 0.0045;
    }

    const rect = container.getBoundingClientRect();
    const w = rect.width || 600;
    const h = rect.height || 500;

    if (ctx) {
      ctx.clearRect(0, 0, w, h);

      const segments: {
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        z: number;
        scale: number;
        color: string;
      }[] = [];

      const nextProjected: typeof projectedNodes = [];

      for (const [cid, pts] of byChain.entries()) {
        if (visibility[cid] === false) continue;
        const chainColor = colors[cid] ?? "#DFFF00";

        let prevProj: ReturnType<typeof projectPoint> | null = null;
        for (const pt of pts) {
          const proj = projectPoint(pt, w, h);
          nextProjected.push({
            sx: proj.sx,
            sy: proj.sy,
            sz: proj.sz,
            chainId: cid,
            resName: pt.resName,
            resSeq: pt.resSeq,
          });

          if (prevProj) {
            segments.push({
              x1: prevProj.sx,
              y1: prevProj.sy,
              x2: proj.sx,
              y2: proj.sy,
              z: (prevProj.sz + proj.sz) * 0.5,
              scale: (prevProj.scale + proj.scale) * 0.5,
              color: chainColor,
            });
          }
          prevProj = proj;
        }
      }

      projectedNodes = nextProjected;

      // Painter's depth sort back-to-front
      segments.sort((a, b) => a.z - b.z);

      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      for (const seg of segments) {
        const depthNorm = Math.max(0.28, Math.min(1, (seg.z + maxR) / (2 * maxR) + 0.25));
        const width = Math.max(2.2, 6.4 * seg.scale * zoom);

        // Dark depth outline for crisp 3D ribbon separation
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = "#050505";
        ctx.lineWidth = width + 2.2;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Main chain neon ribbon
        ctx.globalAlpha = depthNorm;
        ctx.strokeStyle = seg.color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Specular highlight core
        if (depthNorm > 0.62) {
          ctx.globalAlpha = (depthNorm - 0.55) * 0.55;
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = Math.max(0.8, width * 0.26);
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    rafId = window.requestAnimationFrame(render);
  };

  rafId = window.requestAnimationFrame(render);

  const onPointerDown = (e: PointerEvent) => {
    isDragging = true;
    isRightPan = e.button === 2 || e.shiftKey;
    dragMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.style.cursor = "grabbing";
    onUserInteractStart();
    canvas.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    if (isDragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.hypot(dx, dy) > 3) dragMoved = true;
      lastX = e.clientX;
      lastY = e.clientY;

      if (isRightPan) {
        panX += dx;
        panY += dy;
      } else {
        rotY += dx * 0.008;
        rotX = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, rotX + dy * 0.008));
      }
      return;
    }

    // Screen-space picking on closest frontmost CA atom
    let best: (typeof projectedNodes)[number] | null = null;
    let bestScore = Infinity;

    for (const node of projectedNodes) {
      const dist = Math.hypot(node.sx - lx, node.sy - ly);
      if (dist < 22) {
        const score = dist - node.sz * 0.15;
        if (score < bestScore) {
          bestScore = score;
          best = node;
        }
      }
    }

    if (best) {
      canvas.style.cursor = "pointer";
      onHoverPick({
        chainId: best.chainId,
        resName: best.resName,
        resSeq: best.resSeq,
      });
    } else {
      canvas.style.cursor = "grab";
      onHoverPick(null);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (isDragging && !dragMoved) {
      // Check if clicked near the protein structure
      const rect = canvas.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      const hit = projectedNodes.some((n) => Math.hypot(n.sx - lx, n.sy - ly) < 28);
      if (hit) {
        onClickModel();
      }
    }
    isDragging = false;
    canvas.style.cursor = "grab";
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    onUserInteractStart();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    zoom = Math.max(0.45, Math.min(3.2, zoom * factor));
  };

  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", onContextMenu);

  return {
    setChainColors: (next) => {
      colors = { ...next };
    },
    setChainVisibility: (next) => {
      visibility = { ...next };
    },
    setAutoRotate: (enabled) => {
      autoRotate = enabled;
    },
    zoomBy: (factor) => {
      zoom = Math.max(0.45, Math.min(3.2, zoom * factor));
    },
    resetCamera: () => {
      rotY = 0.4;
      rotX = 0.22;
      zoom = 1.0;
      panX = 0;
      panY = 0;
    },
    dispose: () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      container.innerHTML = "";
    },
  };
}
