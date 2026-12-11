"""Tests for the Person 3 scientific data contracts."""

from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.domain.enums import CoordinateSystem
from app.schemas.scientific_contracts import (
    ExtractedConstruct,
    ResidueMappingRequest,
    SequenceComparisonResult,
    SequenceDifference,
    SequenceDifferenceType,
)


def test_residue_mapping_request_drops_target_residue_and_requires_accession() -> None:
    assert "target_residue" not in ResidueMappingRequest.model_fields

    request = ResidueMappingRequest(
        protein_accession="SYNTH_P00001",
        structure_identifier="SYNTH_STRUCT_1",
        source_residue=42,
        source_coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
        target_coordinate_system=CoordinateSystem.PDB_AUTHOR,
        chain_id="A",
    )
    assert request.protein_accession == "SYNTH_P00001"
    assert request.structure_identifier == "SYNTH_STRUCT_1"
    assert request.source_residue == 42
    assert request.chain_id == "A"

    with pytest.raises(ValidationError):
        ResidueMappingRequest(
            source_residue=42,
            source_coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
            target_coordinate_system=CoordinateSystem.PDB_AUTHOR,
        )


def test_residue_mapping_request_structure_identifier_is_optional() -> None:
    request = ResidueMappingRequest(
        protein_accession="SYNTH_P00001",
        source_residue=1,
        source_coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
        target_coordinate_system=CoordinateSystem.PDB_LABEL,
    )
    assert request.structure_identifier is None
    assert request.chain_id is None


def test_sequence_difference_requires_coordinate_system_for_positions() -> None:
    with pytest.raises(ValidationError):
        SequenceDifference(
            type=SequenceDifferenceType.SUBSTITUTION,
            query_start=10,
            query_end=10,
            target_start=10,
            target_end=10,
        )


def test_sequence_difference_accepts_positions_with_coordinate_systems() -> None:
    difference = SequenceDifference(
        type=SequenceDifferenceType.SUBSTITUTION,
        query_start=10,
        query_end=10,
        target_start=10,
        target_end=10,
        query_residues="A",
        target_residues="V",
        query_coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
        target_coordinate_system=CoordinateSystem.CONSTRUCT_RELATIVE,
    )
    assert difference.type == SequenceDifferenceType.SUBSTITUTION


def test_sequence_difference_allows_nullable_positions_for_insertions() -> None:
    difference = SequenceDifference(
        type=SequenceDifferenceType.INSERTION,
        target_start=5,
        target_end=7,
        target_residues="GGG",
        target_coordinate_system=CoordinateSystem.CONSTRUCT_RELATIVE,
    )
    assert difference.query_start is None
    assert difference.query_coordinate_system is None


def test_sequence_comparison_result_carries_typed_differences() -> None:
    result = SequenceComparisonResult(
        query_length=10,
        target_length=10,
        aligned_length=10,
        identity=0.9,
        coverage=1.0,
        query_coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
        target_coordinate_system=CoordinateSystem.CONSTRUCT_RELATIVE,
        differences=[
            SequenceDifference(
                type="substitution",
                query_start=1,
                query_end=1,
                target_start=1,
                target_end=1,
                query_residues="M",
                target_residues="L",
                query_coordinate_system=CoordinateSystem.UNIPROT_CANONICAL,
                target_coordinate_system=CoordinateSystem.CONSTRUCT_RELATIVE,
            )
        ],
    )
    assert len(result.differences) == 1
    assert result.differences[0].type == SequenceDifferenceType.SUBSTITUTION


def test_extracted_construct_experimental_conditions_default_empty() -> None:
    construct = ExtractedConstruct(
        source_name="europe_pmc",
        source_identifier="PMID:00000000",
        retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
        construct_name="SYNTH-KINASE",
    )
    assert construct.experimental_conditions == {}

    detailed = ExtractedConstruct(
        source_name="europe_pmc",
        source_identifier="PMID:00000000",
        retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
        construct_name="SYNTH-KINASE",
        experimental_conditions={"temperature_c": 18, "buffer": "Tris"},
    )
    assert detailed.experimental_conditions["temperature_c"] == 18
