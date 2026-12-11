import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Experimental Evidence Explorer
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Inspect claim-level scientific literature evidence, source excerpts, and conflicting findings.
        </p>
      </div>
      <EmptyState
        badge="Module Skeleton"
        title="Experimental Evidence Explorer is ready for feature development"
        description="No fabricated scientific records are shown. Connect deterministic ingestion pipelines to populate this view."
      />
    </div>
  );
}
