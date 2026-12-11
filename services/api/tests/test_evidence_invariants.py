"""Invariant tests for the Evidence Engine foundation.

These encode the non-negotiable rules: duplicate evidence links are rejected,
residue positions require a coordinate system, generated findings start
pending/unassessed, and revising never overwrites the original statement.
"""

from datetime import UTC, datetime

import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.domain.enums import ReviewStatus, SupportStatus
from app.repositories.dossier_repository import DossierRepository
from app.repositories.finding_repository import FindingRepository
from app.schemas.residue_mapping import ResidueMappingCreate
from app.schemas.scientific_contracts import ExtractedConstruct
from tests.test_new_entities import make_evidence, make_protein


def test_duplicate_dossier_evidence_link_is_rejected(db_session: Session) -> None:
    protein = make_protein(db_session)
    evidence = make_evidence(db_session, protein.id)
    repo = DossierRepository(db_session)
    dossier = repo.create(protein_id=protein.id, research_question="Duplicate link?")
    db_session.commit()

    repo.add_evidence(dossier.id, evidence.id)
    db_session.commit()

    with pytest.raises(IntegrityError):
        repo.add_evidence(dossier.id, evidence.id)
    db_session.rollback()

    assert len(repo.list_evidence(dossier.id)) == 1


def test_residue_position_without_coordinate_system_is_rejected() -> None:
    with pytest.raises(ValidationError):
        ResidueMappingCreate(
            protein_id="protein-1",
            source_residue=10,
            target_residue=20,
            mapping_method="manual",
        )


def test_residue_position_with_coordinate_system_is_accepted() -> None:
    mapping = ResidueMappingCreate(
        protein_id="protein-1",
        source_residue=10,
        target_residue=20,
        source_coordinate_system="uniprot_canonical",
        target_coordinate_system="pdb_author",
        mapping_method="sifts",
    )
    assert mapping.source_coordinate_system == "uniprot_canonical"
    assert mapping.target_coordinate_system == "pdb_author"


def test_extracted_construct_without_coordinate_system_is_rejected() -> None:
    with pytest.raises(ValidationError):
        ExtractedConstruct(
            source_name="europe_pmc",
            source_identifier="PMID:00000000",
            retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
            construct_name="SYNTH-KINASE 1-120",
            start_residue=1,
            end_residue=120,
        )


def test_extracted_construct_with_coordinate_system_is_accepted() -> None:
    construct = ExtractedConstruct(
        source_name="europe_pmc",
        source_identifier="PMID:00000000",
        retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
        construct_name="SYNTH-KINASE 1-120",
        start_residue=1,
        end_residue=120,
        coordinate_system="uniprot_canonical",
    )
    assert construct.coordinate_system == "uniprot_canonical"


def test_new_findings_default_to_pending_and_unassessed(db_session: Session) -> None:
    protein = make_protein(db_session)
    dossier = DossierRepository(db_session).create(
        protein_id=protein.id, research_question="Defaults?"
    )
    db_session.commit()

    finding = FindingRepository(db_session).create(
        dossier_id=dossier.id,
        statement="A generated conclusion.",
        finding_type="expression_host",
    )
    db_session.commit()

    assert finding.support_status == SupportStatus.UNASSESSED.value
    assert finding.review_status == ReviewStatus.PENDING.value
    assert finding.revised_statement is None


def test_revising_a_finding_keeps_the_original_statement(db_session: Session) -> None:
    protein = make_protein(db_session)
    dossier = DossierRepository(db_session).create(
        protein_id=protein.id, research_question="Revise?"
    )
    db_session.commit()

    repo = FindingRepository(db_session)
    finding = repo.create(
        dossier_id=dossier.id,
        statement="Original generated statement.",
        finding_type="expression_host",
    )
    db_session.commit()
    original_id = finding.id
    original_statement = finding.statement

    revised = repo.revise_statement(original_id, "Human-corrected statement.")
    db_session.commit()

    assert revised is not None
    assert revised.statement == original_statement
    assert revised.revised_statement == "Human-corrected statement."
    assert revised.review_status == ReviewStatus.REVISED.value

    reloaded = repo.get_by_id(original_id)
    assert reloaded is not None
    assert reloaded.statement == original_statement
    assert reloaded.revised_statement == "Human-corrected statement."
