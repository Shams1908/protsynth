"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, GitCompare, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Protein, SequenceComparison, SequenceDifferenceType } from "@/types/api";

const PAGE_SIZE = 10;
const ALIGNMENT_WIDTH = 60;

interface AlignmentRow {
  queryStart: number;
  targetStart: number;
  queryChunk: string;
  targetChunk: string;
  marker: string;
}

function buildAlignmentRows(alignedQuery: string, alignedTarget: string): AlignmentRow[] {
  const rows: AlignmentRow[] = [];
  let queryPosition = 1;
  let targetPosition = 1;
  for (let offset = 0; offset < alignedQuery.length; offset += ALIGNMENT_WIDTH) {
    const queryChunk = alignedQuery.slice(offset, offset + ALIGNMENT_WIDTH);
    const targetChunk = alignedTarget.slice(offset, offset + ALIGNMENT_WIDTH);
    let marker = "";
    for (let index = 0; index < queryChunk.length; index += 1) {
      const q = queryChunk[index];
      const t = targetChunk[index];
      if (q === "-" || t === "-") marker += " ";
      else marker += q === t ? "|" : "x";
    }
    rows.push({
      queryStart: queryPosition,
      targetStart: targetPosition,
      queryChunk,
      targetChunk,
      marker,
    });
    queryPosition += queryChunk.replace(/-/g, "").length;
    targetPosition += targetChunk.replace(/-/g, "").length;
  }
  return rows;
}

const DIFFERENCE_LABELS: Record<SequenceDifferenceType, string> = {
  substitution: "SUB",
  insertion: "INS",
  deletion: "DEL",
};

const DIFFERENCE_STYLES: Record<SequenceDifferenceType, string> = {
  substitution: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  insertion: "border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]",
  deletion: "border-rose-500/40 bg-rose-500/10 text-rose-200",
};

function differencePosition(difference: SequenceComparison["differences"][number]): string {
  if (difference.type === "substitution") {
    return `Q${difference.query_start ?? "?"} ↔ T${difference.target_start ?? "?"}`;
  }
  if (difference.type === "insertion") {
    return `T${difference.target_start ?? "?"}–${difference.target_end ?? "?"}`;
  }
  return `Q${difference.query_start ?? "?"}–${difference.query_end ?? "?"}`;
}

export default function ComparisonsPage() {
  const [proteins, setProteins] = useState<Protein[]>([]);
  const [proteinsLoading, setProteinsLoading] = useState(true);
  const [proteinsError, setProteinsError] = useState<string | null>(null);
  const [proteinsReloadToken, setProteinsReloadToken] = useState(0);

  const [referenceId, setReferenceId] = useState("");
  const [comparisonId, setComparisonId] = useState("");

  const [result, setResult] = useState<SequenceComparison | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const [history, setHistory] = useState<SequenceComparison[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyReloadToken, setHistoryReloadToken] = useState(0);

  const loadProteins = useCallback(() => setProteinsReloadToken((token) => token + 1), []);

  useEffect(() => {
    let cancelled = false;
    setProteinsLoading(true);
    setProteinsError(null);
    apiClient
      .listProteins(100, 0)
      .then((response) => {
        if (cancelled) return;
        setProteins(response.items);
        if (response.items.length > 0) {
          setReferenceId((current) => current || response.items[0]!.id);
          setComparisonId(
            (current) => current || response.items[1]?.id || response.items[0]!.id
          );
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setProteins([]);
        setProteinsError(
          err instanceof ApiClientError ? err.message : "Unable to load persisted proteins."
        );
      })
      .finally(() => {
        if (!cancelled) setProteinsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [proteinsReloadToken]);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    apiClient
      .listComparisons(PAGE_SIZE, historyOffset)
      .then((response) => {
        if (cancelled) return;
        setHistory(response.items);
        setHistoryTotal(response.total);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setHistory([]);
        setHistoryError(
          err instanceof ApiClientError ? err.message : "Unable to load comparison history."
        );
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [historyOffset, historyReloadToken]);

  const reference = proteins.find((protein) => protein.id === referenceId) ?? null;
  const canRun = Boolean(referenceId && comparisonId && referenceId !== comparisonId && !running);

  const alignmentRows = useMemo(() => {
    if (!result?.aligned_query || !result?.aligned_target) return [];
    return buildAlignmentRows(result.aligned_query, result.aligned_target);
  }, [result]);

  const differenceCounts = useMemo(() => {
    const counts = { substitution: 0, insertion: 0, deletion: 0 };
    for (const difference of result?.differences ?? []) counts[difference.type] += 1;
    return counts;
  }, [result]);

  const runComparison = async () => {
    if (!canRun) return;
    setRunning(true);
    setRunError(null);
    setResult(null);
    try {
      const comparisonResult = await apiClient.compareSequences({
        query_protein_id: referenceId,
        target_protein_id: comparisonId,
      });
      setResult(comparisonResult);
      setHistoryOffset(0);
      setHistoryReloadToken((token) => token + 1);
    } catch (err) {
      setRunError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to run the comparison. Check that the backend is running."
      );
    } finally {
      setRunning(false);
    }
  };

  const loadFromHistory = async (comparisonIdValue: string) => {
    setRunning(true);
    setRunError(null);
    try {
      setResult(await apiClient.getComparison(comparisonIdValue));
    } catch (err) {
      setRunError(
        err instanceof ApiClientError ? err.message : "Unable to load the comparison."
      );
    } finally {
      setRunning(false);
    }
  };

  const hasHistoryNext = historyOffset + history.length < historyTotal;

  return (
    <div className="space-y-6 pb-12">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Deterministic Alignment • BioPython
        </span>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">
          Cross-Protein Sequence Comparison
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Global Needleman–Wunsch alignment computed by the scientific engine. Identity and
          coverage are deterministic metrics, not AI interpretations. Results are persisted with
          input checksums and the alignment configuration.
        </p>
      </header>

      {proteinsError && (
        <div className="space-y-3">
          <ErrorState title="Unable to load proteins" message={proteinsError} />
          <button
            type="button"
            onClick={loadProteins}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!proteinsError && proteinsLoading && <LoadingSkeleton rows={2} />}

      {!proteinsError && !proteinsLoading && proteins.length === 0 && (
        <div className="space-y-4">
          <EmptyState
            badge="No Persisted Proteins"
            title="Ingest two proteins before comparing sequences"
            description="Comparison uses persisted protein sequences resolved from the database. Search for UniProt accessions in Explore and ingest them first."
          />
          <div className="flex justify-center">
            <Link
              href="/explore"
              className="rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D]"
            >
              Go to Explore
            </Link>
          </div>
        </div>
      )}

      {!proteinsError && !proteinsLoading && proteins.length > 0 && (
        <section className="rounded border border-[#24262B] bg-[#101010]/90 p-4" aria-label="Select proteins">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-zinc-400">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                Reference protein (query)
              </span>
              <select
                aria-label="Select reference protein"
                value={referenceId}
                onChange={(event) => setReferenceId(event.target.value)}
                className="h-10 w-full rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none"
              >
                {proteins.map((protein) => (
                  <option key={protein.id} value={protein.id}>
                    {protein.accession} — {protein.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-zinc-400">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                Comparison protein (target)
              </span>
              <select
                aria-label="Select comparison protein"
                value={comparisonId}
                onChange={(event) => setComparisonId(event.target.value)}
                className="h-10 w-full rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none"
              >
                {proteins.map((protein) => (
                  <option key={protein.id} value={protein.id}>
                    {protein.accession} — {protein.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={runComparison}
              disabled={!canRun}
              className="inline-flex items-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
              {running ? "Comparing…" : "Run comparison"}
            </button>
            {referenceId === comparisonId && (
              <span className="font-mono text-[11px] text-amber-300">
                Select two different proteins to compare.
              </span>
            )}
            {reference && (
              <Link
                href={`/protein/${encodeURIComponent(reference.id)}`}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-[#00E5FF] hover:underline"
              >
                Open reference record <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      )}

      {running && <LoadingSkeleton rows={3} />}

      {runError && (
        <div className="space-y-3">
          <ErrorState title="Comparison failed" message={runError} />
          <button
            type="button"
            onClick={runComparison}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {!running && !result && !runError && proteins.length > 0 && (
        <EmptyState
          badge="No Comparison Yet"
          title="Run a comparison to view deterministic metrics"
          description="Select a reference and comparison protein above, then run the alignment. No fabricated alignment is displayed before a result exists."
        />
      )}

      {result && (
        <section className="space-y-4" aria-label="Comparison result">
          <div className="rounded border border-[#24262B] bg-[#101010] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                Alignment Result
                <span className="ml-2 rounded border border-[#DFFF00]/30 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#DFFF00]">
                  PERSISTED
                </span>
              </h2>
              <span className="font-mono text-[10px] text-zinc-500">
                {result.method} • v{result.algorithm_version ?? "—"}
              </span>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Identity", value: `${(result.identity * 100).toFixed(1)}%`, hint: "matched aligned residue pairs / aligned pairs" },
                { label: "Coverage", value: `${(result.coverage * 100).toFixed(1)}%`, hint: "aligned pairs / longer sequence length" },
                { label: "Aligned length", value: String(result.aligned_length), hint: "columns with a residue in both sequences" },
                { label: "Differences", value: String(result.differences.length), hint: "substitutions + insertions + deletions" },
              ].map((metric) => (
                <div
                  key={metric.label}
                  className="rounded border border-[#24262B] bg-[#0B0B0B] p-3"
                  title={metric.hint}
                >
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    {metric.label}
                  </dt>
                  <dd className="mt-1 text-lg font-semibold text-white">{metric.value}</dd>
                  <p className="mt-1 text-[10px] leading-snug text-zinc-600">{metric.hint}</p>
                </div>
              ))}
            </dl>

            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-zinc-500">
              <span>Query length: {result.query_length}</span>
              <span>Target length: {result.target_length}</span>
              <span>Query frame: {result.query.coordinate_system ?? "not supplied"}</span>
              <span>Target frame: {result.target.coordinate_system ?? "not supplied"}</span>
              <span>Query checksum: {result.query.sequence_checksum?.slice(0, 12) ?? "—"}…</span>
              <span>Target checksum: {result.target.sequence_checksum?.slice(0, 12) ?? "—"}…</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 font-mono text-[10px]">
              <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-200">
                SUB substitution × {differenceCounts.substitution}
              </span>
              <span className="rounded border border-[#00E5FF]/40 bg-[#00E5FF]/10 px-2 py-0.5 text-[#00E5FF]">
                INS insertion × {differenceCounts.insertion}
              </span>
              <span className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-rose-200">
                DEL deletion × {differenceCounts.deletion}
              </span>
            </div>
          </div>

          {alignmentRows.length > 0 && (
            <div className="rounded border border-[#24262B] bg-[#0B0B0B] p-4">
              <h3 className="text-sm font-semibold text-white">Aligned sequences</h3>
              <p className="mt-1 font-mono text-[10px] text-zinc-500">
                Legend: <span className="text-zinc-300">|</span> match ·{" "}
                <span className="text-amber-300">x</span> mismatch ·{" "}
                <span className="text-zinc-400">-</span> gap. Positions are 1-based within each
                input sequence.
              </p>
              <div className="mt-3 overflow-x-auto font-mono text-[11px] leading-relaxed">
                {alignmentRows.map((row, index) => (
                  <div key={index} className="mb-3 whitespace-pre">
                    <div className="text-zinc-300">
                      <span className="mr-2 inline-block w-8 text-right text-zinc-600">
                        {row.queryStart}
                      </span>
                      {row.queryChunk}
                    </div>
                    <div className="text-zinc-600">
                      <span className="mr-2 inline-block w-8" />
                      {row.marker}
                    </div>
                    <div className="text-zinc-300">
                      <span className="mr-2 inline-block w-8 text-right text-zinc-600">
                        {row.targetStart}
                      </span>
                      {row.targetChunk}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded border border-[#24262B] bg-[#101010] p-4">
            <h3 className="text-sm font-semibold text-white">Differences</h3>
            {result.differences.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-400">
                No substitutions, insertions or deletions were found.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {result.differences.map((difference, index) => (
                  <li
                    key={`${difference.type}-${index}`}
                    className="flex flex-wrap items-center gap-3 rounded border border-[#1F2227] bg-[#0B0B0B] px-3 py-2 text-xs"
                  >
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${DIFFERENCE_STYLES[difference.type]}`}
                    >
                      {DIFFERENCE_LABELS[difference.type]}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {differencePosition(difference)}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-300">
                      Query: {difference.query_residues ?? "—"} · Target:{" "}
                      {difference.target_residues ?? "—"}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-600">
                      {difference.query_coordinate_system ?? result.query.coordinate_system ?? "no frame"} /{" "}
                      {difference.target_coordinate_system ?? result.target.coordinate_system ?? "no frame"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded border border-[#24262B] bg-[#101010] p-4">
            <h3 className="text-sm font-semibold text-white">Alignment blocks</h3>
            <p className="mt-1 text-[11px] text-zinc-500">
              Contiguous aligned segments, 1-based inclusive.
            </p>
            {result.alignment_blocks.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-400">No aligned blocks.</p>
            ) : (
              <ul className="mt-2 grid gap-1 font-mono text-[11px] text-zinc-300 sm:grid-cols-2">
                {result.alignment_blocks.map((block, index) => (
                  <li key={index} className="rounded border border-[#1F2227] px-2 py-1">
                    Q {block.query_start}–{block.query_end} ↔ T {block.target_start}–
                    {block.target_end}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section className="space-y-3" aria-label="Comparison history">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Comparison history</h2>
          <span className="font-mono text-[10px] text-zinc-500">{historyTotal} stored</span>
        </div>

        {historyError && (
          <div className="space-y-2">
            <ErrorState title="Unable to load history" message={historyError} />
            <button
              type="button"
              onClick={() => setHistoryReloadToken((token) => token + 1)}
              className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}
        {!historyError && historyLoading && <LoadingSkeleton rows={2} />}
        {!historyError && !historyLoading && history.length === 0 && (
          <p className="text-xs text-zinc-500">No comparisons have been persisted yet.</p>
        )}
        {!historyError && !historyLoading && history.length > 0 && (
          <>
            <ul className="space-y-2">
              {history.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => loadFromHistory(item.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded border border-[#24262B] bg-[#101010] px-3 py-2 text-left hover:border-[#DFFF00]/40"
                  >
                    <span className="font-mono text-[11px] text-zinc-300">
                      {item.query.accession ?? "query"} ↔ {item.target.accession ?? "target"}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      identity {(item.identity * 100).toFixed(1)}% • coverage{" "}
                      {(item.coverage * 100).toFixed(1)}% • {new Date(item.created_at).toLocaleString()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
              <button
                type="button"
                onClick={() => setHistoryOffset((value) => Math.max(0, value - PAGE_SIZE))}
                disabled={historyOffset === 0}
                className="rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => setHistoryOffset((value) => value + PAGE_SIZE)}
                disabled={!hasHistoryNext}
                className="rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}