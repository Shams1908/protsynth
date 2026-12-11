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
removed (i.e. exactly the output of `normalize_protein_sequence`). This is
documentation only — the checksum is **not implemented yet** and the columns are
left `null` until Person 3's normalizer populates them. It identifies which
reference sequence a coordinate frame is relative to.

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
