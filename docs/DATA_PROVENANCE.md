# Data Provenance Policy

1. **No Fabricated Data:** Missing biological attributes are stored as `null` or `"unknown"`/`"unavailable"`.
2. **Source Excerpts:** Literature-derived claims must retain `publication_id` and `source_excerpt`.
3. **Conflicting Findings:** Contradictory experimental outcomes across publications are stored as distinct `evidence` records rather than silently reconciled.
4. **Confidence vs. Verification:** Automated extraction `confidence` (`0.0`–`1.0`) is strictly separate from human `verification_status` (`unverified`, `verified`, `rejected`, `disputed`).
5. **AI Grounding:** Agnes 3.0 Flash agents may only synthesize from supplied `EvidenceContextItem` records and must return `cited_evidence_ids`. Every returned citation is validated server-side against the supplied evidence set: unknown evidence ids and non-verbatim quotes reject the output rather than being repaired.
6. **AI vs. Reviewed:** AI findings are persisted as `pending` and are never auto-approved. Researcher decisions are stored as append-only `review_records`; approving a finding does not modify the underlying evidence and does not imply an entire dossier is established.
7. **Comparison Provenance:** a sequence comparison stores the input sequence checksums, coordinate frames, algorithm/version, alignment configuration and the engine result verbatim. The API never recomputes or approximates an alignment.
8. **Batch Provenance:** batch jobs and items record per-item attempts, outcomes, error codes and timestamps. Progress is derived from persisted state, never simulated.
