import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Platform Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Inspect API connectivity, AI provider mode, and integration timeouts.</p>
      </div>
      <EmptyState
        badge="Module Skeleton"
        title="Platform Settings is ready for feature development"
        description="No fabricated scientific records are shown. Connect deterministic ingestion pipelines to populate this view."
      />
    </div>
  );
}
