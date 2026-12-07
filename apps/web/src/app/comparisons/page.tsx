import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Cross-Protein Comparison</h1>
        <p className="mt-1 text-sm text-slate-500">Compare constructs, expression hosts, and structural coverage across arbitrary proteins.</p>
      </div>
      <EmptyState
        badge="Module Skeleton"
        title="Cross-Protein Comparison is ready for feature development"
        description="No fabricated scientific records are shown. Connect deterministic ingestion pipelines to populate this view."
      />
    </div>
  );
}
