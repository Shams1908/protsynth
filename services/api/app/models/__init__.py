"""Domain ORM models exported for Alembic metadata discovery."""

from app.models.batch import BatchJob, BatchJobItem
from app.models.comparison import SequenceComparison
from app.models.construct import Construct
from app.models.dossier import Dossier, DossierEvidence
from app.models.evidence import Evidence
from app.models.extraction import EvidenceSource, ExtractionRun
from app.models.finding import Finding
from app.models.processing_run import ProcessingRun
from app.models.protein import Protein
from app.models.protein_publication import ProteinPublication
from app.models.publication import Publication
from app.models.publication_full_text import (
    FullTextRetrievalAttempt,
    PublicationFullTextVersion,
    PublicationParagraph,
    PublicationSection,
)
from app.models.residue_mapping import ResidueMapping
from app.models.review_record import ReviewRecord
from app.models.source_snapshot import SourceSnapshot
from app.models.structure import Structure

__all__ = [
    "BatchJob",
    "BatchJobItem",
    "Construct",
    "Dossier",
    "DossierEvidence",
    "Evidence",
    "EvidenceSource",
    "ExtractionRun",
    "Finding",
    "FullTextRetrievalAttempt",
    "ProcessingRun",
    "Protein",
    "ProteinPublication",
    "Publication",
    "PublicationFullTextVersion",
    "PublicationParagraph",
    "PublicationSection",
    "ResidueMapping",
    "ReviewRecord",
    "SequenceComparison",
    "SourceSnapshot",
    "Structure",
]
