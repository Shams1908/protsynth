import { Card } from "@/components/ui/Card";
import { env } from "@/lib/env";

export default function Page() {
  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Platform Settings & Workspace Profile
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Inspect API connectivity, AI provider mode, and workstation configuration.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Backend API Configuration" subtitle="Environment-variable driven integration">
          <dl className="space-y-2.5 font-mono text-xs">
            <div className="flex justify-between border-b border-[#1D2026] pb-2">
              <dt className="text-zinc-500">NEXT_PUBLIC_API_BASE_URL</dt>
              <dd className="text-[#DFFF00]">{env.apiBaseUrl}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">NEXT_PUBLIC_APP_ENV</dt>
              <dd className="text-[#00E5FF]">{env.appEnv}</dd>
            </div>
          </dl>
        </Card>

        <Card title="3D Molecular Viewer Defaults" subtitle="Isolated Mol* boundary configuration">
          <dl className="space-y-2.5 font-mono text-xs">
            <div className="flex justify-between border-b border-[#1D2026] pb-2">
              <dt className="text-zinc-500">Default Chain Palette</dt>
              <dd className="text-zinc-200">ProtSynth Neon (6+ Chains)</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Spatial Background</dt>
              <dd className="text-zinc-200">Chrome Black (#050505)</dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
