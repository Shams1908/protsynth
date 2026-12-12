# Final Core Features (BL-12, BL-11, BL-09, BL-13)

This document describes the final feature wave: deterministic sequence
comparison, researcher-in-the-loop review, evidence-grounded AI synthesis, and
batch processing. It records the contracts, integrity guarantees and honest
runtime limitations.

## Scientific integrity model

Three concepts remain strictly separate throughout:

1. **Scientific observations / computational results** — deterministic
   alignment results, retrieved structures, extracted constructs and persisted
   evidence.
2. **AI-generated interpretations** — summaries, findings and hypotheses. These
   are labelled as AI output and begin unreviewed.
3. **Researcher decisions** — approvals, rejections, revision requests and
   annotations. These are stored in an append-only audit trail.

An AI interpretation is never silently promoted to evidence, and an unreviewed
finding is never presented as an approved conclusion.

## BL-12 — Deterministic sequence comparison

- **Engine of record:** `app/utils/sequence_comparison.SequenceComparer` (P3).
  Global Needleman–Wunsch; `match +2.0`, `mismatch −1.0`, `open gap −10.0`,
  `extend gap −0.5`. Identity = matched aligned pairs / aligned pairs; coverage =
  aligned pairs / max(query length, target length). No second alignment
  algorithm exists in the API or frontend.
- **Additive result field:** `SequenceComparisonResult.aligned_query` /
  `aligned_target` expose the exact gapped strings from the same aligner for
  presentation. Scoring, identity and coverage are unchanged.
- **Persistence:** `sequence_comparisons` stores input checksums, protein
  references, configuration, algorithm/version, the result payload and
  provenance.
- **Coordinates:** persisted proteins default to `uniprot_canonical` (their
  stored sequence is the canonical sequence). Raw input sequences only emit
  positions when their frame is supplied; otherwise positions are `null` and
  residues are still reported. Frames are never converted or guessed.
- **Ambiguity:** accepted ambiguity codes (`BZXJUO`) are compared as ordinary
  symbols and never resolved.
- **Frontend:** reference/comparison protein selection, persisted history,
  identity/coverage metrics with definitions, gapped alignment with explicit
  match/mismatch/gap labels (not colour alone), typed difference list, alignment
  blocks and coordinate frames.

## BL-11 — Human review

- **Subject:** a persisted `Finding`. AI/system findings start `pending` and
  `unassessed`.
- **Lifecycle:** `pending → {approved, rejected, revised}`;
  `approved → {rejected, revised}`; `rejected → {approved, revised}`;
  `revised → {approved, rejected}`. Returning to `pending` is not permitted.
- **Append-only history:** every decision appends a `ReviewRecord` with the
  reviewer, previous status, decision, notes and timestamp. Annotations append a
  record without changing the decision. The original statement, citations and
  evidence are never overwritten.
- **Concurrency:** `Finding.version` is an optimistic-locking version. A decision
  with a stale `expected_version` returns `409 REVIEW_CONFLICT`. The row is also
  locked with `SELECT … FOR UPDATE` where the database supports it.
- **Identity limitation:** there is no authentication system. The reviewer is
  supplied as text; when absent the actor is recorded honestly as
  `"anonymous researcher"`. No fake users are created.

## BL-09 — Evidence-grounded AI synthesis / Copilot

- **Provider reuse:** the existing `AIProvider` abstraction (`AgnesProvider`,
  `MockAIProvider`) is reused. No second provider abstraction or new AI
  dependency is introduced. Credentials come only from environment settings.
- **Retrieval:** evidence is resolved from persisted relationships — dossier
  evidence links (falling back to protein-scoped evidence) or, for protein-only
  requests, protein-scoped evidence linked into a dossier keyed by the research
  question. The context is bounded (50 items).
- **Citation validation:** every finding citation must reference a supplied
  evidence id and quote a verbatim substring of that item's supplied excerpt.
  `cited_evidence_ids` must also be supplied. Any violation rejects the output
  (`422 INVALID_SYNTHESIS_OUTPUT`); it is never repaired. Claims without
  citations are accepted only when explicitly marked `insufficient`.
- **Persistence:** a `ProcessingRun` (`run_type = ai_synthesis`) stores the
  question, evidence ids, structured response, evidence fingerprint, provider,
  model, prompt/synthesis version and status. Valid findings are persisted as
  pending `Finding` rows. API keys are never persisted.
- **Uncertainty:** support status survives as `supported` / `contradicted` /
  `insufficient` / `unassessed`; limitations, missing evidence and suggested
  follow-ups are surfaced. A lack of evidence is never treated as disproof.
- **Re-synthesis:** each synthesis creates new findings. Prior findings and
  review history are preserved; a newer synthesis for the same dossier marks the
  older one `superseded_by`. AI never approves its own findings.
- **Provider states:** not configured → `503 AI_PROVIDER_UNAVAILABLE`; failure →
  `502`; timeout → `504`. Errors never include provider secrets.
- **Frontend:** `/copilot` and `/chat` are connected to the synthesis API with
  protein context, structured findings, validated citation links, uncertainty,
  limitations and review links.

## BL-13 — Batch processing

- **Workflow:** `protein_ingestion`, orchestrating the existing
  `ProteinIngestionService` once per item. Scientific logic is not duplicated.
- **Validation:** non-empty, ≤ 50 items, accession format validated up front.
- **Duplicates:** duplicate accessions within one submission are recorded as
  `skipped` (`DUPLICATE_ITEM`); `idempotency_key` returns the existing job.
- **Item isolation:** each item is processed in its own committed row; a failure
  never erases successful siblings. Permanent errors (not found, invalid
  accession, normalization) are non-retryable; transient upstream/persistence
  errors are retryable.
- **Job status:** `queued`, `running`, `completed`, `completed_with_errors`,
  `failed`, `cancelled`. Progress and counts are recomputed from persisted item
  state, never from memory.
- **Retry:** only failed-and-retryable items are requeued; completed results are
  never overwritten.
- **Cancellation:** cooperative. Pending items are cancelled; a running job stays
  `running` until the runner observes the flag, so cancellation never claims
  success while work continues.
- **Execution & durability:** execution is in-process (`ThreadBatchExecutor`)
  with a dedicated session per job. There is no Celery/Redis/worker. On startup,
  `recover_interrupted_batches` marks jobs left `running` by a dead process as
  `failed` (never falsely completed) and marks running items failed-but-retryable.
  This is a genuine limitation: jobs are not durable across restarts, but no
  false completion is reported.
- **Frontend:** submission with client-side duplicate preview, validation
  errors, history, progress bar from backend state, item outcomes, retry/cancel
  actions and gentle polling (3 s) only while the selected job is non-terminal.

## Cross-feature integration

```
deterministic science → AI interpretation → pending finding → researcher decision
                                              ↑
                                   batch orchestration
```

Evidence, findings and review records are shared entities; no per-feature copy of
the evidence model exists. Provenance (source ids/urls, retrieval time, input
checksums, algorithm/version, provider/model, synthesis version, reviewer and
timestamps, batch metadata) is preserved where the underlying information exists.