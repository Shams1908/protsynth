"use client";

interface ClaimPayloadViewProps {
  structuredPayload: Record<string, unknown> | null | undefined;
  correctedPayload: Record<string, unknown> | null | undefined;
}

function formatPayloadValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map((v) => String(v)).join(", ") : "None";
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function PayloadFieldTable({
  payload,
  emptyMessage,
}: {
  payload: Record<string, unknown> | null | undefined;
  emptyMessage: string;
}) {
  const entries = payload ? Object.entries(payload) : [];
  if (entries.length === 0) {
    return <p className="text-xs text-zinc-500">{emptyMessage}</p>;
  }

  return (
    <dl className="divide-y divide-[#1B1E24] text-xs">
      {entries.map(([key, value]) => (
        <div
          key={key}
          className="flex flex-col justify-between gap-1 py-1.5 sm:flex-row sm:items-start"
        >
          <dt className="font-mono text-[11px] text-zinc-500">{key}</dt>
          <dd className="break-words font-mono text-[11px] text-zinc-200 sm:max-w-[65%] sm:text-right">
            {formatPayloadValue(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Displays the original automated extraction payload alongside any
 * researcher-corrected payload with explicit provenance labels.
 * Never overwrites or hides the original extracted payload.
 */
export function ClaimPayloadView({
  structuredPayload,
  correctedPayload,
}: ClaimPayloadViewProps) {
  const hasCorrection =
    correctedPayload !== null &&
    correctedPayload !== undefined &&
    Object.keys(correctedPayload).length > 0;

  return (
    <div className={`grid gap-3 ${hasCorrection ? "lg:grid-cols-2" : "grid-cols-1"}`}>
      <section
        aria-label="Original extracted payload"
        className="rounded border border-[#22252C] bg-[#0B0B0B] p-3.5"
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#1A1D24] pb-2">
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Original Extracted Payload
          </h3>
          <span className="rounded border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#00E5FF]">
            Automated Extraction (Immutable)
          </span>
        </div>
        <PayloadFieldTable
          payload={structuredPayload}
          emptyMessage="No structured payload was recorded for this legacy evidence item."
        />
      </section>

      {hasCorrection && (
        <section
          aria-label="Researcher corrected payload"
          className="rounded border border-[#DFFF00]/40 bg-[#0E100C] p-3.5"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#252A1B] pb-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#DFFF00]">
              Researcher-Corrected Payload
            </h3>
            <span className="rounded border border-[#DFFF00]/45 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#DFFF00]">
              Curator Override
            </span>
          </div>
          <PayloadFieldTable
            payload={correctedPayload}
            emptyMessage="No researcher correction recorded."
          />
        </section>
      )}
    </div>
  );
}
