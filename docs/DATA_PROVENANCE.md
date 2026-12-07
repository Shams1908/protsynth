# Data Provenance Policy

1. **No Fabricated Data:** Missing biological attributes are stored as `null` or `"unknown"`/`"unavailable"`.
2. **Source Excerpts:** Literature-derived claims must retain `publication_id` and `source_excerpt`.
3. **Conflicting Findings:** Contradictory experimental outcomes across publications are stored as distinct `evidence` records rather than silently reconciled.
4. **Confidence vs. Verification:** Automated extraction `confidence` (`0.0`–`1.0`) is strictly separate from human `verification_status` (`unverified`, `verified`, `rejected`, `disputed`).
5. **AI Grounding:** Agnes 3.0 Flash agents may only synthesize from supplied `EvidenceContextItem` records and must return `cited_evidence_ids`.
