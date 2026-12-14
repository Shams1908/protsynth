import type { DashboardMetric } from "@/types/protsynth";

interface MetricCardProps {
  metric: DashboardMetric;
}

export function MetricCard({ metric }: MetricCardProps) {
  return (
    <article className="ps-panel ps-panel-hover flex flex-col justify-between rounded p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-xs font-medium tracking-wide text-zinc-400">
          {metric.label}
        </h3>
        {metric.isDemo && (
          <span className="rounded border border-[#2C3038] bg-[#15171C] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-zinc-400">
            DEMO
          </span>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <p className="font-mono text-2xl font-semibold tracking-tight text-white">
          {metric.value}
        </p>
        {metric.delta && (
          <span
            className={`font-mono text-xs font-medium ${
              metric.deltaPositive ? "text-[#DFFF00]" : "text-zinc-400"
            }`}
          >
            {metric.delta}
          </span>
        )}
      </div>

      <p className="mt-2 font-mono text-[10px] text-zinc-500">
        {metric.subtitle}
      </p>
    </article>
  );
}
