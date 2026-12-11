import Link from "next/link";

import { Card } from "@/components/ui/Card";
import { env } from "@/lib/env";

export default function AboutPage() {
  return (
    <div className="space-y-6 pb-16">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Platform Architecture
        </span>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
          About ProtSynth
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Evidence-driven protein construct and structural intelligence platform connecting deterministic sequence analysis, multi-chain 3D molecular visualization, and provenance-grounded AI synthesis.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Card
          title="1. Deterministic Scientific Core"
          subtitle="UniProt • RCSB PDB • AlphaFold DB"
        >
          <p className="text-xs leading-relaxed text-zinc-300">
            Sequence alignments, molecular weights, and structure retrieval execute deterministically via FastAPI and BioPython—never fabricated by generative models.
          </p>
        </Card>

        <Card
          title="2. Isolated Mol* 3D Workstation"
          subtitle="Multi-Chain Neon Differentiation"
        >
          <p className="text-xs leading-relaxed text-zinc-300">
            Interactive 3D molecular visualization renders experimental and predicted assemblies in chrome-black spatial contrast with per-chain colour synchronization and visibility controls.
          </p>
        </Card>

        <Card
          title="3. Claim-Level Provenance"
          subtitle="Evidence & Verification Separation"
        >
          <p className="text-xs leading-relaxed text-zinc-300">
            Every extracted biological claim tracks source excerpts, numeric confidence, and independent human verification status across shared OpenAPI 3.1 contracts.
          </p>
        </Card>
      </div>

      <Card
        title="Environment & Integration Configuration"
        subtitle="Prepared for FastAPI backend connectivity via NEXT_PUBLIC_API_BASE_URL"
      >
        <dl className="grid gap-3 font-mono text-xs sm:grid-cols-2">
          <div className="rounded border border-[#1F2228] bg-[#0B0B0B] p-3">
            <dt className="text-[10px] uppercase text-zinc-500">Configured API Endpoint</dt>
            <dd className="mt-1 text-[#DFFF00]">{env.apiBaseUrl}</dd>
          </div>
          <div className="rounded border border-[#1F2228] bg-[#0B0B0B] p-3">
            <dt className="text-[10px] uppercase text-zinc-500">Runtime Environment</dt>
            <dd className="mt-1 text-[#00E5FF]">{env.appEnv}</dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/"
            className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
          >
            Launch Workstation
          </Link>
          <Link
            href="/dashboard"
            className="rounded border border-[#2A2D35] bg-[#14161A] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500"
          >
            View Backend Module Status
          </Link>
        </div>
      </Card>
    </div>
  );
}
