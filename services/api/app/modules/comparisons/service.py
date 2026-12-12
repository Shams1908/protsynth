"""Deterministic sequence-comparison orchestration (P2, BL-12).

This service resolves persisted proteins from the database, validates raw
sequences through the P3 normalizer, delegates the alignment to the existing P3
``SequenceComparer`` (the single source of truth), persists a reproducible
record, and exposes it through typed reads. It never re-implements alignment,
scoring, identity, coverage or coordinate conventions.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, SequenceValidationError
from app.domain.enums import CoordinateSystem
from app.models.comparison import SequenceComparison
from app.repositories.comparison_repository import SequenceComparisonRepository
from app.repositories.protein_repository import ProteinRepository
from app.schemas.comparison import (
    AlignmentConfigInput,
    ComparisonInputRead,
    SequenceComparisonCreate,
    SequenceComparisonRead,
)
from app.schemas.scientific_contracts import (
    SequenceComparisonRequest,
    SequenceComparisonResult,
)
from app.utils.sequence import normalize_protein_sequence, sequence_checksum
from app.utils.sequence_comparison import (
    DEFAULT_ALIGNMENT_CONFIG,
    AlignmentConfig,
    SequenceComparer,
)

__all__ = [
    "COMPARISON_ALGORITHM",
    "COMPARISON_ALGORITHM_VERSION",
    "SequenceComparisonService",
    "comparison_to_read",
]

COMPARISON_ALGORITHM = "biopython_pairwise"
#: Version identifier for the deterministic comparison contract (identity/
#: coverage/difference definitions). Bump only alongside a documented change.
COMPARISON_ALGORITHM_VERSION = "1"


@dataclass(frozen=True)
class _ResolvedInput:
    sequence: str
    protein_id: str | None
    accession: str | None
    checksum: str | None
    coordinate_system: CoordinateSystem | None


class SequenceComparisonService:
    """Coordinates deterministic comparison, persistence, and provenance."""

    def __init__(self, session: Session, comparer: SequenceComparer | None = None) -> None:
        self._session = session
        self._comparer = comparer or SequenceComparer()

    def compare(self, request: SequenceComparisonCreate) -> SequenceComparison:
        query = self._resolve(
            label="query",
            protein_id=request.query_protein_id,
            raw_sequence=request.query_sequence,
            coordinate_system=request.query_coordinate_system,
        )
        target = self._resolve(
            label="target",
            protein_id=request.target_protein_id,
            raw_sequence=request.target_sequence,
            coordinate_system=request.target_coordinate_system,
        )

        config = self._build_config(request.alignment_config)
        # Bind the engine to the requested (default) configuration.
        comparer = SequenceComparer(config)

        scientific_request = SequenceComparisonRequest(
            query_sequence=query.sequence,
            target_sequence=target.sequence,
            query_coordinate_system=query.coordinate_system,
            target_coordinate_system=target.coordinate_system,
        )
        try:
            result = comparer.compare_sequences(scientific_request)
        except ValueError as exc:  # defensive: inputs were already normalized
            raise SequenceValidationError(str(exc)) from exc

        created_at = datetime.now(UTC)
        provenance: dict[str, Any] = {
            "source": "sequence_comparison",
            "algorithm": COMPARISON_ALGORITHM,
            "algorithm_version": COMPARISON_ALGORITHM_VERSION,
            "inputs": {
                "query": {
                    "protein_id": query.protein_id,
                    "accession": query.accession,
                    "sequence_checksum": query.checksum,
                },
                "target": {
                    "protein_id": target.protein_id,
                    "accession": target.accession,
                    "sequence_checksum": target.checksum,
                },
            },
            "computed_at": created_at.isoformat(),
        }

        comparison = SequenceComparisonRepository(self._session).create(
            query_protein_id=query.protein_id,
            target_protein_id=target.protein_id,
            query_sequence_checksum=query.checksum,
            target_sequence_checksum=target.checksum,
            query_length=result.query_length,
            target_length=result.target_length,
            query_coordinate_system=_enum_value(query.coordinate_system),
            target_coordinate_system=_enum_value(target.coordinate_system),
            algorithm=COMPARISON_ALGORITHM,
            algorithm_version=COMPARISON_ALGORITHM_VERSION,
            alignment_config=_config_dict(config),
            result_payload=result.model_dump(mode="json"),
            provenance=provenance,
        )
        self._session.commit()
        return comparison

    # ------------------------------------------------------------------
    # Input resolution
    # ------------------------------------------------------------------
    def _resolve(
        self,
        *,
        label: str,
        protein_id: str | None,
        raw_sequence: str | None,
        coordinate_system: CoordinateSystem | None,
    ) -> _ResolvedInput:
        if protein_id:
            return self._resolve_persisted(protein_id, coordinate_system)
        if raw_sequence is None:
            raise SequenceValidationError(f"A {label} sequence or protein id is required.")
        try:
            normalized = normalize_protein_sequence(raw_sequence)
        except ValueError as exc:
            raise SequenceValidationError(
                f"Invalid {label} sequence: {exc}",
                details={"input": label},
            ) from exc
        return _ResolvedInput(
            sequence=normalized,
            protein_id=None,
            accession=None,
            checksum=sequence_checksum(normalized),
            # A raw sequence's numbering frame is only known if the caller says so.
            coordinate_system=coordinate_system,
        )

    def _resolve_persisted(
        self, protein_id: str, coordinate_system: CoordinateSystem | None
    ) -> _ResolvedInput:
        protein = ProteinRepository(self._session).get_by_id(protein_id)
        if protein is None:
            raise NotFoundError("Protein", protein_id)
        if not protein.sequence:
            raise SequenceValidationError(
                f"Persisted protein '{protein_id}' has no stored sequence to compare.",
                details={"protein_id": protein_id},
            )
        try:
            normalized = normalize_protein_sequence(protein.sequence)
        except ValueError as exc:
            raise SequenceValidationError(
                f"Persisted protein '{protein_id}' has an invalid sequence: {exc}",
                details={"protein_id": protein_id},
            ) from exc
        return _ResolvedInput(
            sequence=normalized,
            protein_id=protein.id,
            accession=protein.accession,
            checksum=protein.sequence_checksum or sequence_checksum(normalized),
            # A persisted protein's stored sequence is its canonical (UniProt)
            # sequence, so its positions are in the canonical frame by default.
            coordinate_system=coordinate_system or CoordinateSystem.UNIPROT_CANONICAL,
        )

    @staticmethod
    def _build_config(input_config: AlignmentConfigInput | None) -> AlignmentConfig:
        if input_config is None:
            return DEFAULT_ALIGNMENT_CONFIG
        return AlignmentConfig(
            mode=input_config.mode,
            match_score=input_config.match_score,
            mismatch_score=input_config.mismatch_score,
            open_gap_score=input_config.open_gap_score,
            extend_gap_score=input_config.extend_gap_score,
        )


def _enum_value(value: CoordinateSystem | None) -> str | None:
    return value.value if value is not None else None


def _config_dict(config: AlignmentConfig) -> dict[str, Any]:
    return {
        "mode": config.mode,
        "match_score": config.match_score,
        "mismatch_score": config.mismatch_score,
        "open_gap_score": config.open_gap_score,
        "extend_gap_score": config.extend_gap_score,
    }


def _coordinate_system(value: str | None) -> CoordinateSystem | None:
    return CoordinateSystem(value) if value else None


def comparison_to_read(comparison: SequenceComparison) -> SequenceComparisonRead:
    """Render a persisted comparison as a typed read (result from storage)."""
    result = SequenceComparisonResult.model_validate(comparison.result_payload)
    provenance = comparison.provenance or {}
    inputs = provenance.get("inputs", {}) if isinstance(provenance, dict) else {}

    def _side_meta(side: str) -> dict[str, Any]:
        value = inputs.get(side, {}) if isinstance(inputs, dict) else {}
        return value if isinstance(value, dict) else {}

    query_meta = _side_meta("query")
    target_meta = _side_meta("target")

    query = ComparisonInputRead(
        protein_id=comparison.query_protein_id,
        accession=query_meta.get("accession"),
        sequence_checksum=comparison.query_sequence_checksum,
        sequence_length=result.query_length,
        coordinate_system=_coordinate_system(comparison.query_coordinate_system),
    )
    target = ComparisonInputRead(
        protein_id=comparison.target_protein_id,
        accession=target_meta.get("accession"),
        sequence_checksum=comparison.target_sequence_checksum,
        sequence_length=result.target_length,
        coordinate_system=_coordinate_system(comparison.target_coordinate_system),
    )

    return SequenceComparisonRead(
        id=comparison.id,
        query=query,
        target=target,
        query_length=result.query_length,
        target_length=result.target_length,
        aligned_length=result.aligned_length,
        identity=result.identity,
        coverage=result.coverage,
        differences=result.differences,
        alignment_blocks=result.alignment_blocks,
        aligned_query=result.aligned_query,
        aligned_target=result.aligned_target,
        method=result.method,
        algorithm=comparison.algorithm,
        algorithm_version=comparison.algorithm_version,
        alignment_config=comparison.alignment_config or {},
        provenance=provenance,
        created_at=comparison.created_at,
    )