"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Send, Sparkles, TriangleAlert } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { ApiClientError, apiClient } from "@/services/api-client";
import type { Protein, SupportStatus, Synthesis, SynthesisFinding } from "@/types/api";

const SUPPORT_STYLES: Record<SupportStatus, string> = {
  unassessed: "border-[#2A2D34] bg-[#15171B] text-zinc-400",
  supported: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  contradicted: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  insufficient: "border-amber-500/40 bg-amber-500/10 text-amber-200",
};

function FindingCard({ finding }: { finding: SynthesisFinding }) {
  return (
    <li className="rounded border border-[#24262B] bg-[#0B0B0B] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#DFFF00]">
          AI GENERATED
        </span>
        <span
          className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${SUPPORT_STYLES[finding.support_status]}`}
        >
          {finding.support_status}
        </span>
        <span className="font-mono text-[10px] text-zinc-600">{finding.finding_type}</span>
        {finding.finding_id && (
          <Link
            href={`/review?finding=${encodeURIComponent(finding.finding_id)}`}
            className="ml-auto font-mono text-[10px] text-[#00E5FF] hover:underline"
          >
            Review this finding
          </Link>
        )}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-zinc-100">{finding.statement}</p>
      {finding.citations.length > 0 && (
        <div className="mt-2 border-t border-[#1A1C20] pt-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Cited evidence
          </p>
          <ul className="mt-1 space-y-1">
            {finding.citations.map((citation) => (
              <li key={citation.evidence_id} className="text-[11px] text-zinc-400">
                <blockquote className="border-l-2 border-[#2A2D34] pl-2 italic text-zinc-300">
                  “{citation.quote}”
                </blockquote>
                <Link
                  href={`/evidence/${encodeURIComponent(citation.evidence_id)}`}
                  className="font-mono text-[10px] text-[#00E5FF] hover:underline"
                >
                  Open evidence {citation.evidence_id.slice(0, 8)}…
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {finding.uncertainties.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] text-zinc-500">
          {finding.uncertainties.map((uncertainty, index) => (
            <li key={index}>{uncertainty}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function SynthesisWorkbench({ title = "Agnes Research Copilot" }: { title?: string }) {
  const [proteins, setProteins] = useState<Protein[]>([]);
  const [proteinsLoading, setProteinsLoading] = useState(true);
  const [proteinsError, setProteinsError] = useState<string | null>(null);
  const [proteinsReloadToken, setProteinsReloadToken] = useState(0);

  const [selectedProteinId, setSelectedProteinId] = useState("");
  const [question, setQuestion] = useState("");

  const [result, setResult] = useState<Synthesis | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const [history, setHistory] = useState<Synthesis[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyReloadToken, setHistoryReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setProteinsLoading(true);
    setProteinsError(null);
    apiClient
      .listProteins(100, 0)
      .then((response) => {
        if (cancelled) return;
        setProteins(response.items);
        setSelectedProteinId((current) => current || response.items[0]?.id || "");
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
    if (!selectedProteinId) {
      setHistory([]);
      return;
    }
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    apiClient
      .listSyntheses({ protein_id: selectedProteinId, limit: 10, offset: 0 })
      .then((response) => {
        if (!cancelled) setHistory(response.items);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setHistory([]);
        setHistoryError(
          err instanceof ApiClientError ? err.message : "Unable to load prior syntheses."
        );
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProteinId, historyReloadToken]);

  const submit = useCallback(async () => {
    if (!question.trim() || !selectedProteinId || submitting) return;
    setSubmitting(true);
    setError(null);
    setErrorCode(null);
    setResult(null);
    try {
      const synthesis = await apiClient.createSynthesis({
        research_question: question.trim(),
        protein_id: selectedProteinId,
      });
      setResult(synthesis);
      setHistoryReloadToken((token) => token + 1);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        setErrorCode(err.code);
      } else {
        setError("Unable to reach the synthesis service.");
      }
    } finally {
      setSubmitting(false);
    }
  }, [question, selectedProteinId, submitting]);

  const openHistory = async (synthesisId: string) => {
    setSubmitting(true);
    setError(null);
    setErrorCode(null);
    try {
      setResult(await apiClient.getSynthesis(synthesisId));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Unable to load the synthesis.");
    } finally {
      setSubmitting(false);
    }
  };

  const providerUnavailable = errorCode === "AI_PROVIDER_UNAVAILABLE";
  const selectedProtein = proteins.find((protein) => protein.id === selectedProteinId) ?? null;

  return (
    <div className="space-y-6 pb-12">
      <header className="border-b border-[#1E2127] pb-5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DFFF00]">
          Evidence-Grounded Synthesis • Researcher Review Required
        </span>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Synthesis is grounded strictly in persisted evidence. Every citation is validated against
          the supplied evidence set; AI output is an interpretation, never a verified conclusion,
          and enters the human review queue as pending.
        </p>
      </header>

      {proteinsError && (
        <div className="space-y-3">
          <ErrorState title="Unable to load proteins" message={proteinsError} />
          <button
            type="button"
            onClick={() => setProteinsReloadToken((token) => token + 1)}
            className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {!proteinsError && proteinsLoading && <LoadingSkeleton rows={2} />}

      {!proteinsError && !proteinsLoading && proteins.length === 0 && (
        <div className="space-y-4">
          <EmptyState
            badge="No Persisted Proteins"
            title="Ingest a protein before asking the copilot"
            description="Synthesis uses evidence associated with a persisted protein. Ingest a protein from UniProt first."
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
        <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
          <aside className="space-y-3" aria-label="Synthesis context">
            <label className="flex flex-col gap-1 text-xs text-zinc-400">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                Protein context
              </span>
              <select
                aria-label="Select protein context"
                value={selectedProteinId}
                onChange={(event) => setSelectedProteinId(event.target.value)}
                className="h-10 rounded border border-[#282B31] bg-[#0B0B0B] px-3 text-sm text-zinc-100"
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
                Research question
              </span>
              <textarea
                aria-label="Research question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                rows={4}
                className="rounded border border-[#282B31] bg-[#0B0B0B] px-3 py-2 text-sm text-zinc-100"
                placeholder="e.g. What expression host was reported for this target?"
              />
            </label>

            <button
              type="button"
              onClick={submit}
              disabled={!question.trim() || !selectedProteinId || submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#DFFF00] bg-[#DFFF00] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#EAFF4D] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? "Synthesizing…" : "Run evidence-grounded synthesis"}
            </button>

            <p className="rounded border border-[#24262B] bg-[#101010] p-3 text-[11px] leading-relaxed text-zinc-500">
              The model may only cite the evidence supplied in this request. Unknown citations or
              non-verbatim quotes cause the output to be rejected, not repaired.
            </p>

            <div className="rounded border border-[#24262B] bg-[#101010] p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-white">Prior syntheses</h2>
                <span className="font-mono text-[10px] text-zinc-600">{history.length}</span>
              </div>
              {historyError && <p className="mt-1 text-[11px] text-rose-300">{historyError}</p>}
              {historyLoading && <p className="mt-1 text-[11px] text-zinc-500">Loading…</p>}
              {!historyLoading && !historyError && history.length === 0 && (
                <p className="mt-1 text-[11px] text-zinc-500">No prior syntheses for this protein.</p>
              )}
              <ul className="mt-2 space-y-1">
                {history.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openHistory(item.id)}
                      className="w-full rounded border border-[#1F2227] bg-[#0B0B0B] px-2 py-1.5 text-left hover:border-[#DFFF00]/40"
                    >
                      <span className="block truncate text-[11px] text-zinc-300">
                        {item.research_question}
                      </span>
                      <span className="font-mono text-[9px] text-zinc-600">
                        {item.status} • {new Date(item.created_at).toLocaleString()}
                        {item.superseded_by ? " • superseded" : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <section className="space-y-4" aria-label="Synthesis result">
            {submitting && <LoadingSkeleton rows={4} />}

            {error && !providerUnavailable && (
              <div className="space-y-3">
                <ErrorState title="Synthesis failed" message={error} />
                <button
                  type="button"
                  onClick={submit}
                  className="inline-flex items-center gap-1.5 rounded border border-[#2A2D35] bg-[#15171B] px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
                </button>
              </div>
            )}

            {providerUnavailable && (
              <div
                role="alert"
                className="rounded border border-amber-500/40 bg-amber-950/30 px-4 py-4 text-sm text-amber-100"
              >
                <p className="flex items-center gap-2 font-semibold">
                  <TriangleAlert className="h-4 w-4" aria-hidden="true" /> AI provider not configured
                </p>
                <p className="mt-1 text-xs text-amber-200">
                  {error} The application does not fabricate a synthesis when the configured provider
                  is unavailable. Configure the provider or use the mock provider for development.
                </p>
              </div>
            )}

            {!submitting && !error && !result && (
              <EmptyState
                badge="No Synthesis Yet"
                title="Ask a question grounded in persisted evidence"
                description="Select a protein and enter a research question. Synthesis is only produced from evidence actually retrieved for that target."
              />
            )}

            {!submitting && result && (
              <>
                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#DFFF00]">
                        AI INTERPRETATION
                      </span>
                      <span className="rounded border border-[#2A2D34] bg-[#15171B] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                        {result.status}
                      </span>
                      <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-amber-200">
                        review required
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-zinc-600">
                      {result.provider ?? "unknown"} / {result.model ?? "unknown"} •{" "}
                      {result.synthesis_version ?? "—"}
                    </span>
                  </div>

                  {result.provider === "mock" && (
                    <p className="mt-2 rounded border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
                      Mock provider output — structural synthesis is simulated for development and
                      is not a scientific result.
                    </p>
                  )}

                  <p className="mt-3 text-xs text-zinc-500">
                    <span className="font-mono uppercase tracking-wider">Question:</span>{" "}
                    {result.research_question}
                  </p>
                  {result.summary && (
                    <p className="mt-2 text-sm leading-relaxed text-zinc-100">{result.summary}</p>
                  )}
                  {result.superseded_by && (
                    <p className="mt-2 text-[11px] text-amber-300">
                      A newer synthesis exists for this dossier; this result may be stale.
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#1A1C20] pt-2 font-mono text-[10px] text-zinc-500">
                    <span>Evidence used: {result.evidence_ids_used.length}</span>
                    <span>Citations: {result.cited_evidence_ids.length}</span>
                    <span>{new Date(result.created_at).toLocaleString()}</span>
                  </div>
                </div>

                <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Sparkles className="h-4 w-4 text-[#DFFF00]" aria-hidden="true" /> Structured
                    findings
                  </h3>
                  {result.findings.length === 0 ? (
                    <p className="mt-2 text-xs text-zinc-400">
                      No evidence-grounded findings were produced. This is an honest empty result,
                      not an error.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {result.findings.map((finding, index) => (
                        <FindingCard key={finding.finding_id ?? index} finding={finding} />
                      ))}
                    </ul>
                  )}
                </div>

                {(result.uncertainties.length > 0 ||
                  result.limitations.length > 0 ||
                  result.missing_evidence.length > 0 ||
                  result.suggested_follow_ups.length > 0) && (
                  <div className="rounded border border-[#24262B] bg-[#101010] p-4">
                    <h3 className="text-sm font-semibold text-white">Uncertainty &amp; limitations</h3>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      {result.uncertainties.length > 0 && (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                            Uncertainty
                          </p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] text-zinc-400">
                            {result.uncertainties.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {result.limitations.length > 0 && (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                            Limitations
                          </p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] text-zinc-400">
                            {result.limitations.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {result.missing_evidence.length > 0 && (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                            Missing evidence
                          </p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] text-amber-300">
                            {result.missing_evidence.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {result.suggested_follow_ups.length > 0 && (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                            Suggested follow-ups
                          </p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] text-zinc-400">
                            {result.suggested_follow_ups.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded border border-[#24262B] bg-[#101010] p-4 text-xs text-zinc-400">
                  AI findings enter the review queue as <strong>pending</strong>. Approval is a
                  researcher decision recorded separately and never implies the whole dossier is
                  established.{" "}
                  <Link href="/review" className="text-[#00E5FF] hover:underline">
                    Open human review
                  </Link>
                  {selectedProtein && (
                    <>
                      {" · "}
                      <Link
                        href={`/protein/${encodeURIComponent(selectedProtein.id)}`}
                        className="text-[#00E5FF] hover:underline"
                      >
                        Protein record
                      </Link>
                    </>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}