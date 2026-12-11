# ProtSynth — P3 Phase 1 Handoff: Scientific Intelligence Foundation

This document hands off **P3 Phase 1 (Scientific Intelligence Foundation)** to the
rest of the team. It records what existed before, what was added, the
scientific behaviour, test coverage, known limitations, and what P2 can consume.

Scope: protein retrieval (UniProt), normalization/validation, FASTA parsing,
sequence checksums, and deterministic sequence comparison. Nothing here is
delegated to an LLM, and no database access is performed.

---

## 1. What was already implemented before P3 Phase 1 (P2 foundation)

- `app/schemas/scientific_contracts.py` — the Pydantic DTOs and `Protocol`
  interfaces: `SequenceComparisonRequest`, `SequenceComparisonResult`,
  `SequenceDifference`, `SequenceDifferenceType`, `SequenceComparisonProtocol`,
  `SourceReference`, `Retrieved*` DTOs, residue-mapping/construct DTOs.
- `app/integrations/uniprot/schemas.py` — `UniProtEntryPayload`,
  `UniProtIntegrationProtocol`.
- `app/integrations/base.py` — `ScientificIntegrationClient` with a single
  `_get_json` helper.
- `app/integrations/uniprot/client.py` — `UniProtClient` stub (no methods).
- `app/pipelines/normalization/protein_normalizer.py` — `NormalizedProteinRecord`,
  `ProteinNormalizerProtocol` (contract only).
- `app/utils/sequence.py` — `normalize_protein_sequence`,
  `summarize_protein_sequence`, `SequenceSummary` (basic alphabet check, no
  FASTA parsing, no checksum).
- `tests/fixtures/uniprot_fixtures.py` — `MockUniProtClient` and a raw entry.
- `docs/SCIENTIFIC_DATA_CONTRACTS.md` — contract documentation.

Baseline test suite: **38 passing**, ruff clean.

## 2. What was added or extended (P3 Phase 1)

- **UniProt integration**: concrete `UniProtClient.fetch_by_accession` /
  `search_entries` with response parsing, error handling, rate-limit handling,
  malformed-payload handling, and retrieval provenance.
- **Shared HTTP base**: `ScientificIntegrationClient` gained an optional
  `transport` (for `httpx.MockTransport`), `_get_response`, `_raise_for_status`
  and `_decode_json`.
- **FASTA parsing**: `parse_fasta` + `FastaRecord` in `app/utils/sequence.py`.
- **Sequence checksum**: `sequence_checksum` (SHA-256) in `app/utils/sequence.py`.
- **Explicit alphabet policy**: `STANDARD_AMINO_ACIDS`, `AMBIGUOUS_AMINO_ACIDS`,
  `ACCEPTED_AMINO_ACIDS`.
- **Protein normalization**: concrete `ProteinNormalizer` and an additive
  optional `NormalizedProteinRecord.sequence_checksum`.
- **Sequence comparison**: `SequenceComparer` implementing
  `SequenceComparisonProtocol` (`app/utils/sequence_comparison.py`).
- **Pipeline coordination**: `ProteinIngestionPipeline`
  (`app/pipelines/ingestion/protein_ingestion.py`).
- **Tests**: 75 new tests across FASTA, checksum, comparison, UniProt HTTP,
  normalization and ingestion.

## 3. UniProt integration behaviour

`UniProtClient` (base `https://rest.uniprot.org`):

| Situation | Behaviour |
| :--- | :--- |
| Accession found | parsed `UniProtEntryPayload` |
| Accession absent (HTTP 404) | `None` |
| HTTP ≥ 400 (other) | `ExternalIntegrationError` |
| HTTP 429 | `ExternalIntegrationError` (mentions rate limit + `Retry-After`) |
| Timeout / transport error | `ExternalIntegrationError` |
| Malformed JSON / non-object body | `ExternalIntegrationError` |
| Search without `results` list | `ExternalIntegrationError` |
| Search result without accession | `ExternalIntegrationError` |
| Blank accession/query | `ValueError` |

`search_entries` builds a Lucene query `(query) AND (organism_name:"…")` when an
organism is supplied. Retrieval provenance (source name, identifier, URL,
tz-aware timestamp) is stored on `raw_annotations["provenance"]`. HTTP is fully
mockable via `httpx.MockTransport`; tests never touch the live API.

## 4. Sequence normalization and validation behaviour

`normalize_protein_sequence` removes FASTA headers and whitespace, upper-cases,
preserves accepted ambiguity codes (`BZXJUO`), and raises `ValueError` on any
symbol outside `ACCEPTED_AMINO_ACIDS`. It never replaces or drops residues.
`ProteinNormalizer.normalize_uniprot_entry` maps a `UniProtEntryPayload` to a
`NormalizedProteinRecord`, computing length and checksum and preserving
annotations verbatim.

## 5. FASTA parsing behaviour

`parse_fasta(text) -> list[FastaRecord]` supports single/multi-record input,
multi-line sequences, blank lines, and empty records. It raises `ValueError` for
sequence data before the first header, an empty header line, or invalid
residues. `raw_sequence` preserves the original residue text for traceability.

## 6. Checksum behaviour

`sequence_checksum(raw)` = lowercase SHA-256 hex digest (64 chars) of the
uppercase, whitespace-free, header-free sequence. Same biological sequence ⇒
same checksum regardless of FASTA formatting, case, or line breaks.

## 7. Sequence comparison behaviour

`SequenceComparer.compare_sequences(request)` performs a global
(Needleman-Wunsch) BioPython alignment with fixed scoring: match `+2.0`,
mismatch `-1.0`, open gap `-10.0`, extend gap `-0.5`. It reports:

- `aligned_length` — aligned residue pairs (both sequences contribute a residue).
- `identity` — identical aligned pairs / `aligned_length`.
- `coverage` — `aligned_length / max(query_length, target_length)`.
- `differences` — typed substitutions / insertions / deletions.
- `alignment_blocks` — contiguous aligned segments (1-based inclusive).

## 8. Coordinate conventions

- Positions are **1-based inclusive** within each sequence.
- Query and target frames are independent; a position is emitted only when its
  frame is supplied on the request. If a frame is omitted, positions are `null`
  but residues are still reported — positions are never guessed and frames are
  never converted.
- Insertions carry target positions only; deletions carry query positions only.
- The four contract frames (`uniprot_canonical`, `construct_relative`,
  `pdb_author`, `pdb_label`) remain distinct. No PDB/construct mapping is done in
  Phase 1.

## 9. Test coverage

New/extended test modules (all offline, deterministic):

- `tests/test_uniprot_client.py` — success, missing, malformed, HTTP errors,
  rate limit, timeout, network failure, provenance, search, blank input.
- `tests/test_fasta_parsing.py` — single/multi record, multiline, empty record,
  malformed, whitespace, invalid residues, raw preservation.
- `tests/test_sequence_utils.py` — alphabet policy, case/whitespace, ambiguity,
  invalid symbols, empty, length, checksums.
- `tests/test_sequence_comparison.py` — identical, substitutions, insertions,
  deletions, coverage, identity, coordinates, orientation, ambiguity, empty
  input, invalid input, missing frames, determinism.
- `tests/test_protein_normalizer.py` — metadata mapping, checksum, invalid/missing
  sequence, provenance preservation.
- `tests/test_protein_ingestion.py` — pipeline coordination with the mock client.

## 10. Known limitations

- UniProt provenance is carried in `raw_annotations` because
  `UniProtEntryPayload` has no dedicated provenance field (see §12 for the
  suggested minimal change).
- `identity`/`coverage` semantics are documented choices, not pinned by the
  contract; downstream code should rely on the documented definitions.
- Only sequence-level coordinates are implemented; no PDB/SIFTS/construct
  mapping.
- The comparison does not use a substitution matrix (BLOSUM); ambiguous residues
  are compared symbol-wise.
- `NormalizedProteinRecord.sequence_checksum` is not yet persisted; P2 must wire
  the normalizer to populate `proteins.sequence_checksum`.

## 11. What P2 can consume

- `UniProtClient` (drop-in for `UniProtIntegrationProtocol`).
- `ProteinNormalizer` (implements `ProteinNormalizerProtocol`).
- `ProteinIngestionPipeline.ingest_accession` / `ingest_search` for
  retrieval → normalization orchestration.
- `NormalizedProteinRecord.sequence_checksum` for the `proteins` column.
- `parse_fasta`, `normalize_protein_sequence`, `sequence_checksum` for sequence
  handling.
- `SequenceComparer` for deterministic comparisons behind any future endpoint.

## 12. Contract limitations and suggested (backward-compatible) changes

The reused contracts were sufficient; no P2 contract was modified. Two optional
minimal changes are suggested for a later coordinated change (not done here):

1. `UniProtEntryPayload` — add optional provenance fields
   (`source_url: str | None`, `retrieved_at: datetime | None`) so provenance
   does not have to live inside `raw_annotations`.
2. `NormalizedProteinRecord` — `sequence_checksum` was added as an optional
   field (default `None`) so existing callers remain compatible.

## 13. What P3 should implement next (Phase 2 — not started)

- Literature retrieval (Europe PMC / PubMed) using the existing `SourceReference`
  / `RetrievedLiterature` DTOs.
- Structure retrieval (RCSB PDB / AlphaFold DB) and structure prioritisation.
- Construct extraction and construct↔sequence mapping.
- Residue mapping (PDBe-SIFTS / deterministic alignment) using
  `ResidueMappingProtocol`.
- Evidence provenance for literature-derived claims.

The Phase 1 building blocks (typed retrieval, provenance-carrying payloads,
deterministic sequence/coordinate handling, checksums) are designed to be reused
directly by those phases.
