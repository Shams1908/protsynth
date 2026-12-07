import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Agnes Research Copilot</h1>
        <p className="mt-1 text-sm text-slate-500">Evidence-grounded synthesis powered by Agnes 3.0 Flash (currently configured with Mock provider).</p>
      </div>
      <EmptyState
        badge="Module Skeleton"
        title="Agnes Research Copilot is ready for feature development"
        description="No fabricated scientific records are shown. Connect deterministic ingestion pipelines to populate this view."
      />
    </div>
  );
}
