"use client";

import { AlertTriangle, BookOpen } from "lucide-react";

import type { EvidenceSource } from "@/types/api";

interface EvidenceSourcesPanelProps {
  sources: EvidenceSource[];
}

interface HighlightResult {
  matched: boolean;
  reason: string | null;
  before: string;
  match: string;
  after: string;
}

/**
 * Verifies exact character-offset alignment before highlighting.
 * Highlights ONLY when `paragraph_text.slice(start, end) === quote_text`.
 */
export function verifyQuoteOffsets(
  paragraphText: string | null | undefined,
  quoteText: string,
  start: number,
  end: number
): HighlightResult {
  if (paragraphText == null) {
    return {
      matched: false,
      reason: "Full paragraph text was not returned by the server for this source.",
      before: "",
      match: "",
      after: "",
    };
  }

  if (start < 0 || end < start || end > paragraphText.length) {
    return {
      matched: false,
      reason: `Recorded offsets [${start}, ${end}) fall outside paragraph length (${paragraphText.length}).`,
      before: "",
      match: "",
      after: "",
    };
  }

  const sliced = paragraphText.slice(start, end);
  if (sliced !== quoteText) {
    return {
      matched: false,
      reason: `Offset slice [${start}, ${end}) does not exactly match the recorded quotation text; inline highlighting disabled to preserve provenance fidelity.`,
      before: "",
      match: "",
      after: "",
    };
  }

  return {
    matched: true,
    reason: null,
    before: paragraphText.slice(0, start),
    match: sliced,
    after: paragraphText.slice(end),
  };
}

export function EvidenceSourcesPanel({ sources }: EvidenceSourcesPanelProps) {
  if (!sources || sources.length === 0) {
    return (
      <section className="ps-panel rounded p-4">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
          Supporting Sources (0)
        </h2>
        <p className="mt-2 text-xs text-zinc-500">
          No linked full-text paragraph sources are attached to this evidence record.
        </p>
      </section>
    );
  }

  return (
    <section className="ps-panel space-y-3 rounded p-4" aria-label="Supporting sources">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
          <BookOpen className="h-3.5 w-3.5 text-[#00E5FF]" aria-hidden="true" />
          <span>Supporting Sources ({sources.length})</span>
        </h2>
        <span className="font-mono text-[10px] text-zinc-500">
          Exact character-offset provenance
        </span>
      </div>

      <ul className="space-y-3">
        {sources.map((src, index) => {
          const check = verifyQuoteOffsets(
            src.paragraph_text,
            src.quote_text,
            src.quote_char_start,
            src.quote_char_end
          );

          return (
            <li
              key={src.id}
              className="space-y-2.5 rounded border border-[#22252C] bg-[#0B0B0B] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A1D24] pb-2 font-mono text-[10px] text-zinc-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-[#2A2D34] bg-[#15171B] px-1.5 py-0.5 text-zinc-200">
                    Source #{index + 1}
                  </span>
                  {src.section_type && (
                    <span className="rounded border border-[#00E5FF]/30 bg-[#00E5FF]/10 px-1.5 py-0.5 uppercase text-[#00E5FF]">
                      {src.section_type}
                    </span>
                  )}
                  {src.section_heading && (
                    <span className="text-zinc-200">{src.section_heading}</span>
                  )}
                  {src.section_path && (
                    <span className="text-zinc-500">Path: {src.section_path}</span>
                  )}
                </div>
                <span className="text-zinc-500">
                  Offsets [{src.quote_char_start}, {src.quote_char_end})
                </span>
              </div>

              <dl className="grid gap-1.5 font-mono text-[10px] text-zinc-400 sm:grid-cols-3">
                <div>
                  <dt className="uppercase text-zinc-500">Publication ID</dt>
                  <dd className="break-all text-zinc-200">{src.publication_id}</dd>
                </div>
                <div>
                  <dt className="uppercase text-zinc-500">Full-Text Version ID</dt>
                  <dd className="break-all text-zinc-200">{src.full_text_version_id}</dd>
                </div>
                <div>
                  <dt className="uppercase text-zinc-500">Paragraph Key</dt>
                  <dd className="break-all text-zinc-200">
                    {src.paragraph_key ?? src.paragraph_id}
                  </dd>
                </div>
              </dl>

              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Recorded Supporting Quotation
                </div>
                <blockquote className="mt-1 rounded border-l-2 border-[#DFFF00] bg-[#121418] px-3 py-2 text-xs italic text-zinc-200">
                  &ldquo;{src.quote_text}&rdquo;
                </blockquote>
              </div>

              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Full Paragraph Context
                </div>

                {check.matched ? (
                  <p className="mt-1 rounded border border-[#1E2128] bg-[#111317] p-3 text-xs leading-relaxed text-zinc-300">
                    {check.before}
                    <mark className="rounded bg-[#DFFF00]/25 px-0.5 text-[#F4FF99] ring-1 ring-[#DFFF00]/45">
                      {check.match}
                    </mark>
                    {check.after}
                  </p>
                ) : (
                  <div className="mt-1 space-y-2">
                    <div
                      role="note"
                      className="flex items-start gap-2 rounded border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200"
                    >
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
                        aria-hidden="true"
                      />
                      <span>{check.reason}</span>
                    </div>
                    {src.paragraph_text && (
                      <p className="rounded border border-[#1E2128] bg-[#111317] p-3 text-xs leading-relaxed text-zinc-400">
                        {src.paragraph_text}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
