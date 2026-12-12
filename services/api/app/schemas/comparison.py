"""Pydantic schemas for deterministic sequence comparisons (BL-12).

The scientific result itself is produced by the P3 ``SequenceComparer`` and is
persisted verbatim; these schemas describe the API request/response envelope and
never re-implement alignment.
"""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.domain.enums import CoordinateSystem
from app.schemas.scientific_contracts import SequenceDifference

#: The only supported alignment mode. Global Needleman-Wunsch is the existing
#: deterministic behaviour; no other mode is accepted.
AlignmentMode = Literal["global"]


class AlignmentConfigInput(BaseModel):
    """Optional, bounded alignment configuration overrides.

    Only the four documented scores are exposed. The scientific definitions of
    identity, coverage, aligned length and residue positions are never changed
    by a caller.
    """

    mode: AlignmentMode = "global"
    match_score: float = 2.0
    mismatch_score: float = -1.0
    open_gap_score: float = -10.0
    extend_gap_score: float = -0.5


class SequenceComparisonCreate(BaseModel):
    """Request to compare two persisted proteins or two explicitly supplied sequences."""

    query_protein_id: str | None = Field(
        default=None, description="Internal UUID of a persisted reference protein."
    )
    target_protein_id: str | None = Field(
        default=None, description="Internal UUID of a persisted comparison protein."
    )
    query_sequence: str | None = Field(
        default=None, description="Raw reference sequence (validated, never resolved)."
    )
    target_sequence: str | None = Field(
        default=None, description="Raw comparison sequence (validated, never resolved)."
    )
    query_coordinate_system: CoordinateSystem | None = None
    target_coordinate_system: CoordinateSystem | None = None
    alignment_config: AlignmentConfigInput | None = None

    @model_validator(mode="after")
    def _one_input_per_side(self) -> "SequenceComparisonCreate":
        for side, protein_id, sequence in (
            ("query", self.query_protein_id, self.query_sequence),
            ("target", self.target_protein_id, self.target_sequence),
        ):
            if bool(protein_id) == bool(sequence):
                raise ValueError(
                    f"Provide exactly one of {side}_protein_id or {side}_sequence."
                )
        return self


class ComparisonInputRead(BaseModel):
    """Resolved metadata for one comparison input."""

    protein_id: str | None = None
    accession: str | None = None
    sequence_checksum: str | None = None
    sequence_length: int | None = None
    coordinate_system: CoordinateSystem | None = None


class SequenceComparisonRead(BaseModel):
    """A persisted, reproducible deterministic sequence comparison."""

    id: str
    query: ComparisonInputRead
    target: ComparisonInputRead
    query_length: int
    target_length: int
    aligned_length: int
    identity: float
    coverage: float
    differences: list[SequenceDifference] = Field(default_factory=list)
    alignment_blocks: list[dict[str, int]] = Field(default_factory=list)
    aligned_query: str | None = None
    aligned_target: str | None = None
    method: str
    algorithm: str
    algorithm_version: str | None = None
    alignment_config: dict[str, Any] = Field(default_factory=dict)
    provenance: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime