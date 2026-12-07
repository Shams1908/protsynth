import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Protein Explorer</h1>
        <p className="mt-1 text-sm text-slate-500">Search and inspect arbitrary protein targets, sequences, and construct lineages.</p>
      </div>
      <EmptyState
        badge="Module Skeleton"
        title="Protein Explorer is ready for feature development"
        description="No fabricated scientific records are shown. Connect deterministic ingestion pipelines to populate this view."
      />
    </div>
  );
}
