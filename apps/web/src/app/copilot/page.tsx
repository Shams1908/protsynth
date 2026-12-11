import Link from "next/link";

import { EmptyState } from "@/components/ui/EmptyState";

export default function Page() {
  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">
            Agnes Research Copilot
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Evidence-grounded synthesis powered by Agnes 3.0 Flash (currently configured with Mock provider).
          </p>
        </div>
        <Link
          href="/chat"
          className="rounded border border-[#DFFF00] bg-[#DFFF00] px-3.5 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
        >
          Open Full-Screen AI Chat Console
        </Link>
      </div>
      <EmptyState
        badge="Mock Provider Active"
        title="Dedicated AI Chat Console Available at /chat"
        description="Launch the full-screen ProtSynth AI chat interface to explore mock protein conversations and structure previews."
      />
    </div>
  );
}
