import { MetricCard } from "@/components/dashboard/MetricCard";
import { ProteinTrendChart } from "@/components/dashboard/ProteinTrendChart";
import { Card } from "@/components/ui/Card";
import { DEMO_DASHBOARD_METRICS, DEMO_PROTEIN_CATALOG } from "@/data/mock-proteins";

export default function AnalyticsPage() {
  return (
    <div className="space-y-6 pb-16">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Telemetry & Benchmarks • Demo Dataset
        </span>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
          Structural Intelligence Analytics
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Platform coverage metrics, assembly complexity distribution, and experimental resolution benchmarks.
        </p>
      </header>

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {DEMO_DASHBOARD_METRICS.map((metric) => (
          <MetricCard key={metric.id} metric={metric} />
        ))}
      </div>

      {/* Main Trend Chart */}
      <ProteinTrendChart />

      {/* Resolution & Chain Distribution Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Experimental Resolution Benchmark"
          subtitle="Resolution (Å) across indexed reference structures"
          badge="DEMO"
        >
          <div className="space-y-3">
            {DEMO_PROTEIN_CATALOG.map((p) => {
              const res = p.resolutionAngstrom ?? 3.0;
              const barPercent = Math.max(20, Math.min(100, Math.round((3.5 - res) * 45)));
              return (
                <div key={p.id} className="space-y-1">
                  <div className="flex justify-between font-mono text-xs">
                    <span className="text-zinc-200">
                      {p.pdbId} • {p.shortName}
                    </span>
                    <span className="text-[#DFFF00]">{res.toFixed(2)} Å</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded bg-[#181A1F]">
                    <div
                      className="h-full rounded bg-[#DFFF00]"
                      style={{ width: `${barPercent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card
          title="Quaternary Chain Multiplicity"
          subtitle="Subunit & macromolecular entity count per target"
          badge="DEMO"
        >
          <div className="space-y-3">
            {DEMO_PROTEIN_CATALOG.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded border border-[#1E2127] bg-[#0B0B0B] px-3.5 py-2.5"
              >
                <div>
                  <span className="text-xs font-semibold text-white">{p.name}</span>
                  <span className="block font-mono text-[10px] text-zinc-500">
                    {p.experimentalMethod} • {p.molecularWeightKda} kDa
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {p.chains.map((c) => (
                    <span
                      key={c.chainId}
                      title={`Chain ${c.chainId}`}
                      className="flex h-5 w-5 items-center justify-center rounded font-mono text-[10px] font-bold text-[#050505]"
                      style={{ backgroundColor: c.defaultColor }}
                    >
                      {c.chainId}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
