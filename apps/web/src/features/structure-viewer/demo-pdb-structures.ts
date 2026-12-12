/**
 * Deterministic multi-chain 3D protein coordinate generator (standard PDB format).
 *
 * Used as an offline-resilient fallback whenever external RCSB PDB network requests
 * are unavailable (e.g. air-gapped environments, tests, or sandboxed runs), while
 * producing valid peptide backbone (N, CA, C, O, CB) + HELIX/SHEET records so Mol*
 * renders realistic 3D cartoon ribbons with distinct chains A–F.
 */

import type { ProteinChainInfo } from "@/types/protsynth";

const AMINO_ACIDS = [
  "ALA",
  "LEU",
  "VAL",
  "GLU",
  "LYS",
  "ARG",
  "HIS",
  "PHE",
  "ASP",
  "SER",
  "THR",
  "TYR",
] as const;

function padLeft(str: string, width: number): string {
  return str.length >= width ? str.slice(0, width) : " ".repeat(width - str.length) + str;
}

function padRight(str: string, width: number): string {
  return str.length >= width ? str.slice(0, width) : str + " ".repeat(width - str.length);
}

function formatCoord(val: number): string {
  return padLeft(val.toFixed(3), 8);
}

function formatAtomLine(
  serial: number,
  atomName: string,
  resName: string,
  chainId: string,
  resSeq: number,
  x: number,
  y: number,
  z: number,
  element: string
): string {
  const atomField = atomName.length === 4 ? atomName : ` ${padRight(atomName, 3)}`;
  return (
    "ATOM  " +
    padLeft(String(serial), 5) +
    " " +
    atomField +
    " " +
    padRight(resName, 3) +
    " " +
    chainId.slice(0, 1) +
    padLeft(String(resSeq), 4) +
    "    " +
    formatCoord(x) +
    formatCoord(y) +
    formatCoord(z) +
    "  1.00 85.00          " +
    padLeft(element, 2) +
    "  "
  );
}

function formatHelixLine(
  helixSerial: number,
  helixId: string,
  chainId: string,
  startResName: string,
  startSeq: number,
  endResName: string,
  endSeq: number
): string {
  const length = endSeq - startSeq + 1;
  return (
    "HELIX  " +
    padLeft(String(helixSerial), 3) +
    " " +
    padLeft(helixId, 3) +
    " " +
    padRight(startResName, 3) +
    " " +
    chainId.slice(0, 1) +
    " " +
    padLeft(String(startSeq), 4) +
    "  " +
    padRight(endResName, 3) +
    " " +
    chainId.slice(0, 1) +
    " " +
    padLeft(String(endSeq), 4) +
    "  1" +
    " ".repeat(30) +
    padLeft(String(length), 5)
  );
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Generates a folded multi-helix globin/bundle protomer trace centered at `offset`
 * and rotated around Y/Z by `chainIndex` so multi-chain oligomers form realistic
 * symmetric quaternary assemblies.
 */
function buildProtomerCaTrace(chainIndex: number, totalChains: number, seedOffset: number): Vec3[] {
  // 4 helices connected by smooth 4-residue turns (total 64 residues per chain)
  const segments: { start: Vec3; end: Vec3; count: number; helical: boolean }[] = [
    { start: { x: -7, y: -9, z: -4 }, end: { x: -7, y: 11, z: -3 }, count: 14, helical: true },
    { start: { x: -6, y: 12, z: -1 }, end: { x: 4, y: 12, z: 3 }, count: 4, helical: false },
    { start: { x: 6, y: 11, z: 4 }, end: { x: 6, y: -9, z: 5 }, count: 14, helical: true },
    { start: { x: 5, y: -11, z: 3 }, end: { x: -1, y: -11, z: -5 }, count: 4, helical: false },
    { start: { x: -2, y: -9, z: -6 }, end: { x: 8, y: 8, z: -6 }, count: 13, helical: true },
    { start: { x: 8, y: 10, z: -4 }, end: { x: 2, y: 11, z: 4 }, count: 3, helical: false },
    { start: { x: 0, y: 9, z: 6 }, end: { x: -8, y: -7, z: 6 }, count: 12, helical: true },
  ];

  const localPoints: Vec3[] = [];
  const radius = 2.3;
  const radPerRes = (100 * Math.PI) / 180; // standard alpha-helix 100 deg/residue

  segments.forEach((seg, segIdx) => {
    const axis = sub(seg.end, seg.start);
    const u = normalize(axis);
    const ref = Math.abs(u.x) < 0.8 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const e1 = normalize(cross(u, ref));
    const e2 = normalize(cross(u, e1));

    for (let i = 0; i < seg.count; i++) {
      const t = seg.count > 1 ? i / (seg.count - 1) : 0;
      const base = add(seg.start, scale(axis, t));
      if (seg.helical) {
        const angle = i * radPerRes + segIdx * 0.7 + seedOffset;
        const radial = add(scale(e1, Math.cos(angle) * radius), scale(e2, Math.sin(angle) * radius));
        localPoints.push(add(base, radial));
      } else {
        const arch = Math.sin(t * Math.PI) * 2.1;
        localPoints.push(add(base, scale(e1, arch)));
      }
    }
  });

  // Position chains in a quaternary ring / tetrahedral-like arrangement
  const angle = (chainIndex / Math.max(totalChains, 1)) * Math.PI * 2;
  const ringRadius = totalChains === 1 ? 0 : totalChains === 2 ? 13 : 16.5;
  const zShift = totalChains >= 4 ? (chainIndex % 2 === 0 ? -5.5 : 5.5) : 0;

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  return localPoints.map((p) => {
    const rx = p.x * cosA - p.z * sinA;
    const rz = p.x * sinA + p.z * cosA;
    return {
      x: rx + Math.cos(angle) * ringRadius,
      y: p.y + (chainIndex % 2 === 0 ? 1.5 : -1.5),
      z: rz + Math.sin(angle) * ringRadius + zShift,
    };
  });
}

/**
 * Generates a standards-compliant multi-chain PDB document for the given protein catalog entry.
 */
export function generateFallbackPdbData(pdbId: string, chains: ProteinChainInfo[]): string {
  const lines: string[] = [];
  const safeChains: ProteinChainInfo[] =
    chains.length > 0
      ? chains
      : [
          {
            chainId: "A",
            name: "Primary Chain A",
            region: "Core Domain",
            residueRange: "1-64",
            residueCount: 64,
            defaultColor: "#DFFF00",
            role: "Primary subunit",
          },
        ];

  const seed = pdbId
    .split("")
    .reduce((acc, ch, idx) => acc + ch.charCodeAt(0) * (idx + 1), 0) * 0.13;

  lines.push(
    padRight(`HEADER    STRUCTURAL PROTEIN                      11-DEC-26   ${pdbId.toUpperCase()}`, 80)
  );
  lines.push(
    padRight(
      `TITLE     PROTSYNTH OFFLINE DEMO COORDINATE MODEL FOR ${pdbId.toUpperCase()}`,
      80
    )
  );

  // Add HELIX records for each chain's 4 helical segments
  // Segment residue ranges in our 64-aa protomer: [1..14], [19..32], [37..49], [53..64]
  const helixRanges: [number, number][] = [
    [1, 14],
    [19, 32],
    [37, 49],
    [53, 64],
  ];

  let helixSerial = 1;
  safeChains.forEach((chain) => {
    const cid = chain.chainId.slice(0, 1) || "A";
    helixRanges.forEach(([startSeq, endSeq]) => {
      const startRes = AMINO_ACIDS[(startSeq + helixSerial) % AMINO_ACIDS.length]!;
      const endRes = AMINO_ACIDS[(endSeq + helixSerial) % AMINO_ACIDS.length]!;
      lines.push(
        formatHelixLine(
          helixSerial,
          `H${helixSerial}`,
          cid,
          startRes,
          startSeq,
          endRes,
          endSeq
        )
      );
      helixSerial++;
    });
  });

  let atomSerial = 1;

  safeChains.forEach((chain, chainIdx) => {
    const cid = chain.chainId.slice(0, 1) || "A";
    const caTrace = buildProtomerCaTrace(chainIdx, safeChains.length, seed);

    for (let i = 0; i < caTrace.length; i++) {
      const resSeq = i + 1;
      const resName = AMINO_ACIDS[(i + chainIdx * 3) % AMINO_ACIDS.length]!;
      const ca = caTrace[i]!;
      const prev = caTrace[Math.max(0, i - 1)]!;
      const next = caTrace[Math.min(caTrace.length - 1, i + 1)]!;

      const forward = normalize(sub(next, prev));
      const ref = Math.abs(forward.y) < 0.85 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
      const side = normalize(cross(forward, ref));
      const up = normalize(cross(side, forward));

      const nPos = add(ca, scale(forward, -1.45));
      const cPos = add(ca, scale(forward, 1.52));
      const oPos = add(cPos, add(scale(up, 1.23), scale(side, 0.2)));
      const cbPos = add(ca, add(scale(side, 1.35), scale(up, -0.7)));

      lines.push(formatAtomLine(atomSerial++, "N", resName, cid, resSeq, nPos.x, nPos.y, nPos.z, "N"));
      lines.push(formatAtomLine(atomSerial++, "CA", resName, cid, resSeq, ca.x, ca.y, ca.z, "C"));
      lines.push(formatAtomLine(atomSerial++, "C", resName, cid, resSeq, cPos.x, cPos.y, cPos.z, "C"));
      lines.push(formatAtomLine(atomSerial++, "O", resName, cid, resSeq, oPos.x, oPos.y, oPos.z, "O"));
      lines.push(formatAtomLine(atomSerial++, "CB", resName, cid, resSeq, cbPos.x, cbPos.y, cbPos.z, "C"));
    }

    const lastResName = AMINO_ACIDS[(caTrace.length - 1 + chainIdx * 3) % AMINO_ACIDS.length]!;
    lines.push(
      `TER   ${padLeft(String(atomSerial++), 5)}      ${padRight(lastResName, 3)} ${cid}${padLeft(
        String(caTrace.length),
        4
      )}`
    );
  });

  lines.push("END                                                                             ");
  return lines.join("\n");
}
