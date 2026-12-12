"""Scientific data contracts for Person 3 (typed DTOs + Protocol interfaces).

This module defines *contracts only*. No retrieval, alignment, or external HTTP
call is implemented here. Person 3 implements these ``Protocol`` interfaces
against live sources and deterministic BioPython code:

- structure retrieval   (RCSB PDB / AlphaFold DB)
- literature retrieval  (Europe PMC / PubMed)
- construct extraction  (from literature)
- residue mapping       (PDBe-SIFTS / deterministic alignment)
- sequence comparison   (BioPython)

Existing UniProt and protein-normalizer contracts are re-exported rather than
duplicated.
"""

from datetime import date, datetime
from enum import StrEnum
from typing import Any, Protocol, runtime_checkable

from pydantic import BaseModel, Field, model_validator

from app.domain.enums import CoordinateSystem, MappingStatus
from app.integrations.uniprot.schemas import (
    UniProtEntryPayload,
    UniProtIntegrationProtocol,
)
from app.pipelines.normalization.protein_normalizer import (
    NormalizedProteinRecord,
    ProteinNormalizerProtocol,
)
from app.schemas.common import StructureType


class SourceReference(BaseModel):
    """Provenance header every retrieved DTO carries.

    A retrieved scientific object is meaningless without knowing where it came
    from, what its source-specific identifier is, and when it was fetched.
    """

    source_name: str = Field(..., min_length=1)
    source_identifier: str = Field(..., min_length=1)
    source_url: str | None = None
    retrieved_at: datetime


class ExcerptLocation(BaseModel):
    """Best-effort location of an excerpt inside its source."""

    section: str | None = None
    figure: str | None = None
    table: str | None = None
    page: str | None = None
    residue_range: str | None = None
    raw_locator: dict[str, Any] = Field(default_factory=dict)


class RetrievedExcerpt(BaseModel):
    """An exact excerpt and where it lives in the source."""

    text: str = Field(..., min_length=1)
    location: ExcerptLocation = Field(default_factory=ExcerptLocation)


class RetrievedStructure(SourceReference):
    """A retrieved experimental or predicted 3D structure."""

    structure_type: StructureType = StructureType.UNKNOWN
    experimental_method: str | None = None
    resolution: float | None = None
    chain_id: str | None = None
    coordinate_system: CoordinateSystem | None = None
    sequence_coverage: float | None = None
    payload: dict[str, Any] | None = None


class RetrievedLiterature(SourceReference):
    """A retrieved publication plus any verbatim excerpts extracted from it."""

    title: str
    authors: list[str] = Field(default_factory=list)
    journal: str | None = None
    publication_date: date | None = None
    doi: str | None = None
    abstract: str | None = None
    excerpts: list[RetrievedExcerpt] = Field(default_factory=list)
    publication_status: str | None = None


class ExtractedConstruct(SourceReference):
    """A construct extracted from a source, with coordinate frame and excerpt."""

    construct_name: str = Field(..., min_length=1)
    protein_accession: str | None = None
    start_residue: int | None = None
    end_residue: int | None = None
    coordinate_system: CoordinateSystem | None = None
    sequence: str | None = None
    mutations: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    expression_host: str | None = None
    reported_outcome: str | None = None
    experimental_conditions: dict[str, Any] = Field(default_factory=dict)
    excerpt: RetrievedExcerpt | None = None

    @model_validator(mode="after")
    def _require_coordinate_system(self) -> "ExtractedConstruct":
        has_position = self.start_residue is not None or self.end_residue is not None
        if has_position and self.coordinate_system is None:
            raise ValueError(
                "Construct residue positions require an explicit coordinate_system."
            )
        return self


class ResidueMappingRequest(BaseModel):
    """A request to map a source residue into a target coordinate frame.

    ``target_residue`` is deliberately absent: the mapping produces it and it
    appears on ``ResidueMappingResult``.
    """

    protein_accession: str = Field(..., min_length=1)
    structure_identifier: str | None = None
    source_residue: int
    source_coordinate_system: CoordinateSystem
    target_coordinate_system: CoordinateSystem
    chain_id: str | None = None


class ResidueMappingResult(BaseModel):
    """A single mapped residue pair with its frame, method, and provenance."""

    source_residue: int
    target_residue: int
    source_coordinate_system: CoordinateSystem
    target_coordinate_system: CoordinateSystem
    mapping_method: str
    mapping_status: MappingStatus = MappingStatus.UNRESOLVED
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    chain_id: str | None = None
    insertion_code: str | None = None
    reference_sequence_checksum: str | None = None
    source_name: str | None = None
    source_identifier: str | None = None
    source_url: str | None = None
    retrieved_at: datetime | None = None


class SequenceComparisonRequest(BaseModel):
    """A request to compare a query sequence against a target sequence."""

    query_sequence: str
    target_sequence: str
    query_coordinate_system: CoordinateSystem | None = None
    target_coordinate_system: CoordinateSystem | None = None


class SequenceDifferenceType(StrEnum):
    """The kind of difference between query and target at one locus."""

    SUBSTITUTION = "substitution"
    INSERTION = "insertion"
    DELETION = "deletion"


class SequenceDifference(BaseModel):
    """A single difference between query and target.

    All positions are 1-based. A position is never accepted without its
    coordinate system: any populated query position requires
    ``query_coordinate_system`` and any populated target position requires
    ``target_coordinate_system``. Positions are nullable where not applicable
    (e.g. an insertion has no query residues).
    """

    type: SequenceDifferenceType
    query_start: int | None = None
    query_end: int | None = None
    target_start: int | None = None
    target_end: int | None = None
    query_residues: str | None = None
    target_residues: str | None = None
    query_coordinate_system: CoordinateSystem | None = None
    target_coordinate_system: CoordinateSystem | None = None

    @model_validator(mode="after")
    def _require_coordinate_systems(self) -> "SequenceDifference":
        if (self.query_start is not None or self.query_end is not None) and (
            self.query_coordinate_system is None
        ):
            raise ValueError("Query positions require query_coordinate_system.")
        if (self.target_start is not None or self.target_end is not None) and (
            self.target_coordinate_system is None
        ):
            raise ValueError("Target positions require target_coordinate_system.")
        return self


class SequenceComparisonResult(BaseModel):
    """Deterministic sequence comparison result (no LLM involvement)."""

    query_length: int
    target_length: int
    aligned_length: int
    identity: float = Field(..., ge=0.0, le=1.0)
    coverage: float = Field(..., ge=0.0, le=1.0)
    query_coordinate_system: CoordinateSystem | None = None
    target_coordinate_system: CoordinateSystem | None = None
    differences: list[SequenceDifference] = Field(default_factory=list)
    alignment_blocks: list[dict[str, int]] = Field(default_factory=list)
    method: str = "biopython_pairwise"
    # Additive presentation fields: the exact gapped alignment strings produced
    # by the same aligner (``-`` denotes a gap). They are derived directly from
    # the deterministic alignment and never recomputed by the API/frontend.
    aligned_query: str | None = None
    aligned_target: str | None = None


@runtime_checkable
class StructureRetrievalProtocol(Protocol):
    """Deterministic retrieval of experimental/predicted structures."""

    async def fetch_structures(self, protein_accession: str) -> list[RetrievedStructure]:
        """Return all structures known for an accession; empty if none."""
        ...


@runtime_checkable
class LiteratureRetrievalProtocol(Protocol):
    """Deterministic retrieval of publications and verbatim excerpts."""

    async def search_literature(
        self, query: str, *, limit: int = 20
    ) -> list[RetrievedLiterature]:
        """Search literature by free-text query."""
        ...

    async def fetch_literature(self, source_identifier: str) -> RetrievedLiterature | None:
        """Fetch a single publication by source identifier; None if absent."""
        ...


@runtime_checkable
class ConstructExtractionProtocol(Protocol):
    """Extraction of reported constructs from a retrieved publication."""

    async def extract_constructs(
        self, publication: RetrievedLiterature
    ) -> list[ExtractedConstruct]:
        """Return constructs reported by the publication; never fabricate."""
        ...


@runtime_checkable
class ResidueMappingProtocol(Protocol):
    """Deterministic mapping of residues between explicit coordinate frames."""

    def map_residues(self, request: ResidueMappingRequest) -> list[ResidueMappingResult]:
        """Return deterministic mapping results; empty when unmappable."""
        ...


@runtime_checkable
class SequenceComparisonProtocol(Protocol):
    """Deterministic BioPython sequence comparison."""

    def compare_sequences(
        self, request: SequenceComparisonRequest
    ) -> SequenceComparisonResult:
        """Return an alignment summary; never delegated to an LLM."""
        ...


__all__ = [
    "ConstructExtractionProtocol",
    "ExcerptLocation",
    "ExtractedConstruct",
    "LiteratureRetrievalProtocol",
    "NormalizedProteinRecord",
    "ProteinNormalizerProtocol",
    "ResidueMappingProtocol",
    "ResidueMappingRequest",
    "ResidueMappingResult",
    "RetrievedExcerpt",
    "RetrievedLiterature",
    "RetrievedStructure",
    "SequenceComparisonProtocol",
    "SequenceComparisonRequest",
    "SequenceComparisonResult",
    "SequenceDifference",
    "SequenceDifferenceType",
    "SourceReference",
    "StructureRetrievalProtocol",
    "UniProtEntryPayload",
    "UniProtIntegrationProtocol",
]
