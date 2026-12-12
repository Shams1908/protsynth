"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useDossier } from "@/features/dossiers/hooks/useDossier";
import { useProtein } from "@/features/proteins/hooks/useProtein";

export function DossierDetailView({ dossierId }: { dossierId: string }) {
  const { dossier, isLoading, error, reload } = useDossier(dossierId);
  const { protein: associatedProtein } = useProtein(dossier?.protein_id ?? null);
  const evidenceLinks = dossier?.evidence ?? [];

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2127] pb-4">
        <Link
          href="/dossiers"
          className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 hover:text-[#DFFF00]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Dossiers</span>
        </Link>

        <button
          type="button"
          onClick={() => void reload()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded border border-[#282B33] bg-[#101010] px-3 py-1 font-mono text-xs text-zinc-300 hover:border-[#DFFF00]/50 hover:text-[#DFFF00] disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {isLoading && <LoadingSkeleton rows={4} />}

      {!isLoading && error && (
        <ErrorState
          title={
            error.isNotImplemented
              ? "Dossier Detail Endpoint Not Registered"
              : error.isNotFound
                ? "Dossier Not Found (HTTP 404)"
                : `Unable to Load Dossier (${error.code})`
          }
          message={error.message}
        />
      )}

      {!isLoading && !error && dossier && (
        <div className="space-y-5">
          <header className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/15 px-2 py-0.5 font-mono text-xs font-semibold uppercase text-[#DFFF00]">
                Status: {dossier.status}
              </span>
              <span className="font-mono text-xs text-zinc-400">
                UUID: {dossier.id}
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-white">
              {dossier.research_question}
            </h1>
          </header>

          <div className="grid gap-4 md:grid-cols-2">
            <Card
              title="Dossier Metadata"
              subtitle="GET /api/v1/dossiers/{id}"
              badge="LIVE API"
            >
              <dl className="space-y-2.5 font-mono text-xs">
                <div className="flex justify-between border-b border-[#1D2026] pb-2">
                  <dt className="text-zinc-500">Dossier ID</dt>
                  <dd className="text-zinc-200">{dossier.id}</dd>
                </div>
                <div className="flex justify-between border-b border-[#1D2026] pb-2">
                  <dt className="text-zinc-500">Lifecycle Status</dt>
                  <dd className="uppercase text-[#DFFF00]">{dossier.status}</dd>
                </div>
                <div className="flex justify-between border-b border-[#1D2026] pb-2">
                  <dt className="text-zinc-500">Created At</dt>
                  <dd className="text-zinc-200">{dossier.created_at}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Updated At</dt>
                  <dd className="text-zinc-200">{dossier.updated_at}</dd>
                </div>
              </dl>
            </Card>

            <Card
              title="Associated Protein Target"
              subtitle="Linked via dossier.protein_id"
            >
              <div className="space-y-3 text-xs">
                <div className="font-mono text-zinc-400">
                  Target UUID:{" "}
                  <span className="text-zinc-100">{dossier.protein_id}</span>
                </div>

                {associatedProtein && (
                  <div className="rounded border border-[#22252C] bg-[#0B0B0B] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {associatedProtein.name}
                      </span>
                      <span className="font-mono text-[#DFFF00]">
                        {associatedProtein.accession}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-zinc-400">
                      {associatedProtein.organism ?? "Organism unavailable"}
                    </p>
                  </div>
                )}

                <Link
                  href={`/protein/${encodeURIComponent(dossier.protein_id)}`}
                  className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 py-2 font-mono text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
                >
                  <span>Open Target 3D Workstation</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          </div>

          <Card
            title="Evidence References"
            subtitle={`${evidenceLinks.length} reference${evidenceLinks.length === 1 ? "" : "s"} linked to this dossier`}
            badge="APPEND-ONLY"
          >
            {evidenceLinks.length === 0 ? (
              <p className="text-xs text-zinc-400">
                This dossier has no evidence references yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {evidenceLinks.map((link) => (
                  <li
                    key={link.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#22252C] bg-[#0B0B0B] px-3 py-2"
                  >
                    <Link
                      href={`/evidence/${encodeURIComponent(link.evidence_id)}`}
                      className="inline-flex items-center gap-1.5 font-mono text-xs text-[#DFFF00] hover:underline"
                    >
                      <span>Evidence {link.evidence_id}</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {link.created_at}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
