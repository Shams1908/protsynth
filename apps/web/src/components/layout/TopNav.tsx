import { env } from "@/lib/env";

export function TopNav() {
  return (
    <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-6">
      <div className="flex items-center gap-3">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
          Workspace
        </span>
        <span className="text-sm font-semibold text-slate-900">Arbitrary Protein Investigation</span>
      </div>
      <div className="flex items-center gap-3 text-xs">
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-600">
          Env: {env.appEnv}
        </span>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
          API: {env.apiBaseUrl}
        </span>
      </div>
    </header>
  );
}
