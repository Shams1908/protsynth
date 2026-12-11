import Link from "next/link";

import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Protein Explorer</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Search and inspect arbitrary protein targets, sequences, and construct lineages.
          </p>
        </div>
        <Link
          href="/explore"
          className="rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
        >
          Open Demo Structure Catalog
        </Link>
      </div>
      <EmptyState
        badge="Backend Ingestion Boundary"
        title="Live UniProt / PostgreSQL Registry Awaiting Ingestion"
        description="No fabricated database records are persisted here. Use the Demo Structure Catalog (/explore) or connect deterministic ingestion pipelines."
      />
    </div>
  );
}
