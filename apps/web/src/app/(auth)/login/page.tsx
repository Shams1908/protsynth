import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Sign In</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Authentication and RBAC will be enabled in a future milestone.
        </p>
      </div>
      <EmptyState
        badge="Module Skeleton"
        title="Sign In is ready for feature development"
        description="No fabricated scientific records are shown. Connect deterministic ingestion pipelines to populate this view."
      />
    </div>
  );
}
