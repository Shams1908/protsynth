# Scientific Data Contracts (for Person 3)

These contracts are defined in `services/api/app/schemas/scientific_contracts.py`.
They are **interfaces and DTOs only** — no retrieval, alignment, or HTTP call is
implemented here. Person 3 implements the `Protocol` interfaces. Nothing in this
document is real data; the worked example is **synthetic**.

## Principles

1. **Deterministic retrieval vs. AI reasoning.** External lookups, sequences,
   coordinates, and alignments are deterministic and are never delegated to an LLM.
2. **Provenance is mandatory.** Every retrieved object carries a source name, a
   source-specific identifier, a source URL (when known), and a retrieval time.
   Where a claim is extracted from text, the exact excerpt and its location are
   captured verbatim.
3. **Null over guess.** A missing scientific value is `null`. It is never
   defaulted to a plausible-looking value.
4. **Coordinates are explicit.** A residue position is never accepted without a
   coordinate system (see below).

## Reused existing contracts (do not duplicate)

| Contract | Location | Purpose |
| :--- | :--- | :--- |
| `UniProtEntryPayload` | `app/integrations/uniprot/schemas.py` | Typed UniProt entry |
| `UniProtIntegrationProtocol` | `app/integrations/uniprot/schemas.py` | `fetch_by_accession`, `search_entries` |
| `NormalizedProteinRecord` | `app/pipelines/normalization/protein_normalizer.py` | Validated protein record |
| `ProteinNormalizerProtocol` | `app/pipelines/normalization/protein_normalizer.py` | `normalize_uniprot_entry` |

These are re-exported from `scientific_contracts.py`; Person 3 must not
re-declare them.

## Shared provenance DTOs

### `SourceReference`
Common header on every retrieved DTO.
- `source_name: str` (required)
- `source_identifier: str` (required) — e.g. `4HHB`, `PMID:12345678`, `AF-P04637-F1`
- `source_url: str | None`
- `retrieved_at: datetime` (required, tz-aware)

### `ExcerptLocation`
Where an excerpt lives inside its source. All fields optional.
`section`, `figure`, `table`, `page`, `residue_range`, `raw_locator: dict`.

### `RetrievedExcerpt`
- `text: str` (required, non-empty) — the exact, verbatim excerpt
- `location: ExcerptLocation`

## Interfaces

### 1. Structure retrieval — `StructureRetrievalProtocol`
- **Input:** `protein_accession: str`
- **Output:** `list[RetrievedStructure]` (empty when none; never fabricated)
- **`RetrievedStructure`** extends `SourceReference`:
  `structure_type` (`experimental`/`predicted`/`unknown`), `experimental_method`,
  `resolution`, `chain_id`, `coordinate_system`, `sequence_coverage`, `payload`.

### 2. Literature retrieval — `LiteratureRetrievalProtocol`
- **Input:** `query: str`, `limit: int = 20` → **Output:** `list[RetrievedLiterature]`
- **Input:** `source_identifier: str` → **Output:** `RetrievedLiterature | None`
- **`RetrievedLiterature`** extends `SourceReference`:
  `title`, `authors`, `journal`, `publication_date`, `doi`, `abstract`,
  `excerpts: list[RetrievedExcerpt]`, `publication_status`
  (e.g. `active`/`corrected`/`retracted` — raw source status, never inferred).

### 3. Construct extraction — `ConstructExtractionProtocol`
- **Input:** `publication: RetrievedLiterature`
- **Output:** `list[ExtractedConstruct]` (empty when the source reports none)
- **`ExtractedConstruct`** extends `SourceReference`:
  `construct_name`, `protein_accession`, `start_residue`, `end_residue`,
  `coordinate_system`, `sequence`, `mutations`, `tags`, `expression_host`,
  `reported_outcome`, `experimental_conditions: dict` (defaults to `{}`),
  `excerpt: RetrievedExcerpt | None`.
  If `start_residue`/`end_residue` are set, `coordinate_system` is required
  (validated by the DTO).

### 4. Residue mapping — `ResidueMappingProtocol`
- **Input:** `ResidueMappingRequest` — `protein_accession` (required),
  optional `structure_identifier`, `source_residue`,
  `source_coordinate_system`, `target_coordinate_system`, optional `chain_id`.
  `target_residue` is **not** an input: the mapping produces it.
- **Output:** `list[ResidueMappingResult]` (empty when unmappable).
- **`ResidueMappingResult`:** both residues, both coordinate systems,
  `mapping_method`, `mapping_status` (`MappingStatus`), optional `confidence`
  (0.0–1.0), optional `chain_id` / `insertion_code` /
  `reference_sequence_checksum`, and optional source provenance.

### 5. Sequence comparison — `SequenceComparisonProtocol`
- **Input:** `SequenceComparisonRequest` — `query_sequence`, `target_sequence`,
  optional coordinate systems.
- **Output:** `SequenceComparisonResult` — `query_length`, `target_length`,
  `aligned_length`, `identity` (0.0–1.0), `coverage` (0.0–1.0), optional
  coordinate systems, `differences: list[SequenceDifference]`,
  `alignment_blocks`, `method` (`biopython_pairwise`).
  This is deterministic BioPython work and must never call an LLM.
  Implemented by `app/utils/sequence_comparison.SequenceComparer` (P3 Phase 1) —
  see "Implemented scientific behaviour" below for alignment, coordinate and
  identity/coverage semantics.
- **`SequenceDifference`:** `type` (`substitution`/`insertion`/`deletion`),
  1-based `query_start`/`query_end`/`target_start`/`target_end` (nullable where
  not applicable), `query_residues`/`target_residues`, plus
  `query_coordinate_system`/`target_coordinate_system`. Any populated position
  requires its coordinate system (validated by the DTO).

## Coordinate rules

- `CoordinateSystem` values: `uniprot_canonical`, `construct_relative`,
  `pdb_author`, `pdb_label`. They are **not interchangeable**.
- `uniprot_canonical` is 1-based on the canonical UniProt sequence;
  `construct_relative` is 1-based within the construct;
  `pdb_author` and `pdb_label` are the PDB's two distinct numbering schemes.
- A residue position is **never** accepted by a schema without its coordinate
  system. `ResidueMappingCreate` requires both frames, and `ExtractedConstruct`
  requires a frame whenever a residue range is present.
- A `reference_sequence_checksum` disambiguates which reference sequence a frame
  is relative to when the canonical sequence may differ.

## Reference sequence checksums

`sequence_checksum` (on `proteins`) and `reference_sequence_checksum` (on
`constructs` and `residue_mappings`) are defined as the **SHA-256** hex digest of
the normalized sequence: uppercase, with all whitespace and any FASTA header
removed (i.e. exactly the output of `normalize_protein_sequence`). The checksum
is implemented in `app/utils/sequence.py` as `sequence_checksum()` and is
populated on `NormalizedProteinRecord.sequence_checksum` by the concrete
`ProteinNormalizer` (P3 Phase 1). The persistence columns remain `null` until P2
wires the normalizer into the ingestion pipeline. It identifies which reference
sequence a coordinate frame is relative to.

## Null handling

- Missing values are `null` (or omitted). Optional DTO fields default to `None`.
- Empty collections mean "none found", not "unknown"; a collection is never
  filled with a placeholder element.
- `confidence` is optional and, when present, is 0.0–1.0. It is always separate
  from `mapping_status` / `support_status` / `review_status`.
- Generated findings start `support_status = unassessed` and
  `review_status = pending`; the AI provider must cite only supplied evidence.

## AI provider finding contract

`StructuredResearchResponse` carries `findings: list[StructuredFinding]`. Each
`StructuredFinding` has `statement`, `finding_type`,
`citations: list[EvidenceCitation]` (`evidence_id` + verbatim `quote`), and
`uncertainties`. A `quote` must be a verbatim substring of the cited item's
supplied excerpt, and `evidence_id` must reference an item that was actually
supplied. When no evidence is supplied, `findings` is empty.

Additive optional fields: `StructuredFinding.support_status`
(`supported`/`contradicted`/`insufficient`/`unassessed`) and
`StructuredResearchResponse.research_question`, `limitations`,
`missing_evidence`, `suggested_follow_ups`, `synthesis_version`. The synthesis
orchestrator validates every citation against the supplied evidence set and
rejects (`422 INVALID_SYNTHESIS_OUTPUT`) any unknown evidence id or non-verbatim
quote. A finding with no citations is accepted only when explicitly marked
`insufficient`. Persisted AI findings begin `pending` / `unassessed`.

## Worked example (SYNTHETIC)

The following is fabricated for illustration only — it is not real data.

```python
from datetime import UTC, datetime

from app.schemas.scientific_contracts import (
    ExtractedConstruct,
    RetrievedExcerpt,
)

# Synthetic: no such accession, publication, or construct exists.
construct = ExtractedConstruct(
    source_name="europe_pmc",
    source_identifier="PMID:00000000",
    source_url="https://example.invalid/PMID:00000000",
    retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
    construct_name="SYNTH-KINASE 1-120",
    protein_accession="SYNTH_P00001",
    start_residue=1,
    end_residue=120,
    coordinate_system="uniprot_canonical",
    expression_host="E. coli BL21(DE3)",
    excerpt=RetrievedExcerpt(
        text="The catalytic domain (residues 1-120) was expressed in E. coli BL21(DE3).",
    ),
)

# A construct with a residue range but no coordinate system is rejected:
# ExtractedConstruct(... start_residue=1, end_residue=120) -> pydantic.ValidationError
```

## Implemented scientific behaviour (P3 Phase 1)

The behaviour below is implemented in `app/utils/sequence.py`,
`app/utils/sequence_comparison.py`, `app/integrations/uniprot/client.py`,
`app/pipelines/normalization/protein_normalizer.py` and
`app/pipelines/ingestion/protein_ingestion.py`. It is deterministic and covered
by offline tests; none of it calls an LLM or the network.

### Amino-acid alphabet

- Canonical (20): `ACDEFGHIKLMNPQRSTVWY` (`STANDARD_AMINO_ACIDS`).
- Accepted ambiguous / special: `BZXJUO` (`AMBIGUOUS_AMINO_ACIDS`) —
  `B`=Asx, `Z`=Glx, `J`=Leu/Ile, `X`=unknown, `U`=selenocysteine,
  `O`=pyrrolysine.
- Accepted alphabet = union (`ACCEPTED_AMINO_ACIDS`).
- Any other symbol (digits, `-`, `*`, punctuation, …) is **invalid** and raises
  `ValueError`; invalid characters are never silently replaced or dropped, and
  accepted ambiguity codes are never resolved to canonical residues.

### Sequence normalization rules

`normalize_protein_sequence(raw)`:

1. FASTA header lines (starting with `>`) are removed.
2. All whitespace, including line breaks, is removed.
3. Characters are upper-cased.
4. Accepted ambiguity codes are preserved unchanged.
5. Invalid symbols raise `ValueError("Invalid amino acid symbol(s): …")`.

Normalization is deterministic and idempotent. `summarize_protein_sequence`
returns `SequenceSummary(cleaned_sequence, length, molecular_weight_da)`; the
molecular weight is `None` for empty or ambiguity-containing sequences
(BioPython cannot compute it).

### FASTA parsing

`parse_fasta(text) -> list[FastaRecord]`:

- A record begins at a line whose stripped form starts with `>`.
- Blank lines are ignored and multi-line sequences are joined.
- `FastaRecord` fields: `header`, `identifier` (first header token),
  `description` (remainder of the header), `sequence` (normalized / validated /
  upper-case), `raw_sequence` (original residue text, preserved for
  traceability), `length`, `checksum`.
- An empty record (header with no residues) yields an empty sequence.
- Sequence data before the first header, or an empty header line, raises
  `ValueError` (malformed FASTA).
- Residues are validated through `normalize_protein_sequence`; invalid residues
  raise `ValueError`.
- Empty / whitespace-only input yields `[]`.

Responsibility split: `parse_fasta` owns record structure only and delegates
character normalization/validation to `normalize_protein_sequence`.

### Sequence checksum

`sequence_checksum(raw) -> str` returns the lowercase **SHA-256** hex digest
(64 chars) of the normalized sequence (uppercase, no whitespace, no FASTA
header). Formatting differences therefore never change the checksum of the same
biological sequence.

### UniProt integration

`UniProtClient` implements `UniProtIntegrationProtocol`:

- `fetch_by_accession(accession)` — `GET /uniprotkb/{accession}.json`.
  - HTTP 404 → `None` (absent, not an error).
  - HTTP 429 → `ExternalIntegrationError` (message notes rate limiting and any
    `Retry-After`).
  - Other HTTP ≥ 400 → `ExternalIntegrationError`.
  - Malformed/non-JSON body or non-object payload → `ExternalIntegrationError`.
  - Timeout / transport failure → `ExternalIntegrationError`.
- `search_entries(query, organism=None, limit=20)` — `GET /uniprotkb/search`
  with a Lucene query and optional organism filter. A response without a
  `results` list, or a result without an accession, raises
  `ExternalIntegrationError`.
- A blank accession/query raises `ValueError`.
- HTTP access is isolated inside the integration layer; tests mock it with
  `httpx.MockTransport`.

Retrieval provenance is preserved on `UniProtEntryPayload.raw_annotations`,
because the reused contract has no dedicated provenance field:

```python
raw_annotations["provenance"] = {
    "source_name": "uniprot",
    "source_identifier": <accession>,
    "source_url": <requested URL>,
    "retrieved_at": <tz-aware ISO-8601 timestamp>,
}
```

### Protein normalization

`ProteinNormalizer.normalize_uniprot_entry(entry) -> NormalizedProteinRecord`:

- Normalizes/validates the sequence; invalid residues raise `ValueError`.
- Computes `sequence_length` and `sequence_checksum`.
  `NormalizedProteinRecord.sequence_checksum` is the only P3 addition to the
  record — optional, default `None`, backward compatible.
- Preserves `raw_annotations` verbatim on `annotations` (provenance survives).
- Missing/empty sequence → `sequence`, `sequence_length` and
  `sequence_checksum` are all `None`.

### Sequence comparison

`SequenceComparer` implements `SequenceComparisonProtocol`.

Deterministic alignment configuration (`DEFAULT_ALIGNMENT_CONFIG`):

- mode `global` (Needleman-Wunsch); `match_score = +2.0`,
  `mismatch_score = -1.0`, `open_gap_score = -10.0`,
  `extend_gap_score = -0.5`.
- Ambiguous residues are treated as ordinary symbols: equal symbols match,
  different symbols mismatch; they are never resolved.

Result semantics:

- `query_length` / `target_length`: normalized sequence lengths.
- `aligned_length`: alignment columns in which **both** sequences contribute a
  residue (aligned residue pairs, i.e. excluding gap columns).
- `identity`: `matched_pairs / aligned_length` (0.0 when `aligned_length == 0`).
- `coverage`: `aligned_length / max(query_length, target_length)`.
- `differences`: typed `SequenceDifference` entries
  (`substitution`/`insertion`/`deletion`).
- `alignment_blocks`: contiguous aligned segments, 1-based inclusive
  (`query_start`, `query_end`, `target_start`, `target_end`).
- `method`: `"biopython_pairwise"`.
- `aligned_query` / `aligned_target` (additive): the exact gapped alignment
  strings produced by the same aligner (`-` denotes a gap), exposed for
  presentation. They are never recomputed by the API or frontend, and do not
  change scoring, identity or coverage.

Coordinates:

- All reported positions are **1-based inclusive** within each sequence; the
  query and target frames are independent.
- `query_coordinate_system` / `target_coordinate_system` are carried from the
  request. A position is emitted **only** when its frame is known; when the
  request omits a frame the positions are left `null` while residues are still
  reported. Positions are never guessed and frames are never converted.
- Insertions have target positions only; deletions have query positions only;
  substitutions have both.

Error handling:

- Invalid residues raise `ValueError` (via the normalizer); sequences are never
  modified to make them alignable.
- Empty sequences are handled explicitly because the BioPython aligner rejects
  zero-length sequences: both empty → all-zero result with no differences; one
  empty → a single full-length insertion/deletion.
