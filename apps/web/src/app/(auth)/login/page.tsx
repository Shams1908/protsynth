import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Sign In</h1>
        <p className="mt-1 text-sm text-slate-500">Authentication and RBAC will be enabled in a future milestone.</p>
      </div>
      <EmptyState
        badge="Module Skeleton"
        title="Sign In is ready for feature development"
        description="No fabricated scientific records are shown. Connect deterministic ingestion pipelines to populate this view."
      />
    </div>
  );
}
