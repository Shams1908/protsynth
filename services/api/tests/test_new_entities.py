"""Create/read round-trips for the new Evidence Engine entities.

Each new table gets at least one create-then-read test so the DTO contracts and
the ORM mapping stay in lockstep.
"""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.ai.providers.base import EvidenceCitation
from app.domain.enums import DossierStatus, RunStatus
from app.models.evidence import Evidence
from app.models.protein import Protein
from app.repositories.dossier_repository import DossierRepository
from app.repositories.finding_repository import FindingRepository
from app.repositories.processing_run_repository import ProcessingRunRepository
from app.repositories.source_snapshot_repository import SourceSnapshotRepository
from app.schemas.dossier import DossierEvidenceRead, DossierRead
from app.schemas.finding import FindingRead
from app.schemas.processing_run import ProcessingRunRead
from app.schemas.source_snapshot import SourceSnapshotRead


def make_protein(db_session: Session) -> Protein:
    protein = Protein(
        accession="ENG_ACC_0001",
        name="Evidence Engine Target",
        organism="Homo sapiens",
        sequence="MKTAYIAKQRQISFVKSHFSRQ",
        sequence_length=22,
        gene_names=["eng1"],
        annotations={},
        source="test_fixture",
    )
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)
    return protein


def make_evidence(db_session: Session, protein_id: str) -> Evidence:
    evidence = Evidence(
        entity_type="protein",
        entity_id=protein_id,
        evidence_type="expression_host",
        extracted_claim="Construct was expressed in E. coli BL21(DE3).",
        source_excerpt="Expressed in E. coli BL21(DE3).",
        verification_status="unverified",
        provenance={},
    )
    db_session.add(evidence)
    db_session.commit()
    db_session.refresh(evidence)
    return evidence


def test_dossier_create_and_read(db_session: Session) -> None:
    protein = make_protein(db_session)
    repo = DossierRepository(db_session)
    dossier = repo.create(
        protein_id=protein.id, research_question="Was the construct expressed in E. coli?"
    )
    db_session.commit()

    read = DossierRead.model_validate(repo.get_by_id(dossier.id))
    assert read.protein_id == protein.id
    assert read.research_question.startswith("Was the construct")
    assert read.status == DossierStatus.OPEN


def test_dossier_evidence_create_and_list(db_session: Session) -> None:
    protein = make_protein(db_session)
    evidence = make_evidence(db_session, protein.id)
    repo = DossierRepository(db_session)
    dossier = repo.create(protein_id=protein.id, research_question="Q1")
    link = repo.add_evidence(dossier.id, evidence.id)
    db_session.commit()

    read = DossierEvidenceRead.model_validate(link)
    assert read.dossier_id == dossier.id
    assert read.evidence_id == evidence.id

    links = repo.list_evidence(dossier.id)
    assert [item.evidence_id for item in links] == [evidence.id]


def test_processing_run_create_and_read(db_session: Session) -> None:
    protein = make_protein(db_session)
    dossiers = DossierRepository(db_session)
    dossier = dossiers.create(protein_id=protein.id, research_question="Q2")
    db_session.commit()

    repo = ProcessingRunRepository(db_session)
    run = repo.create(
        run_type="literature_retrieval",
        dossier_id=dossier.id,
        input_payload={"query": "construct expression"},
    )
    db_session.commit()

    read = ProcessingRunRead.model_validate(run)
    assert read.run_type == "literature_retrieval"
    assert read.dossier_id == dossier.id
    assert read.status == RunStatus.QUEUED
    assert read.retryable is False
    assert read.retry_count == 0
    assert read.error_code is None
    assert read.started_at is None
    assert read.created_at is not None


def test_finding_create_and_read(db_session: Session) -> None:
    protein = make_protein(db_session)
    dossier = DossierRepository(db_session).create(
        protein_id=protein.id, research_question="Q3"
    )
    db_session.commit()

    repo = FindingRepository(db_session)
    finding = repo.create(
        dossier_id=dossier.id,
        statement="The construct was expressed in E. coli BL21(DE3).",
        finding_type="expression_host",
        citations=[EvidenceCitation(evidence_id="ev-1", quote="Expressed in E. coli BL21(DE3).")],
        uncertainties=["Single reported source."],
    )
    db_session.commit()

    read = FindingRead.model_validate(finding)
    assert read.statement.startswith("The construct was expressed")
    assert read.revised_statement is None
    assert read.citations[0].evidence_id == "ev-1"
    assert read.citations[0].quote == "Expressed in E. coli BL21(DE3)."
    assert read.uncertainties == ["Single reported source."]


def test_source_snapshot_create_and_read(db_session: Session) -> None:
    repo = SourceSnapshotRepository(db_session)
    snapshot = repo.create(
        source_name="uniprot",
        source_identifier="SYNTH_P00001",
        source_url="https://example.invalid/uniprot/SYNTH_P00001",
        retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
        content_hash="sha256:abc",
        payload={"entryType": "UniProtKB reviewed"},
        publication_status="active",
    )
    db_session.commit()

    read = SourceSnapshotRead.model_validate(snapshot)
    assert read.source_name == "uniprot"
    assert read.source_identifier == "SYNTH_P00001"
    assert read.content_hash == "sha256:abc"
    assert read.payload == {"entryType": "UniProtKB reviewed"}
    assert read.publication_status == "active"
    assert read.id == snapshot.id
