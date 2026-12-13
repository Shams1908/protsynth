"""FastAPI dependency injection helpers."""

from collections.abc import Generator

from fastapi import Depends
from sqlalchemy.orm import Session

from app.ai.providers.agnes_provider import AgnesProvider
from app.ai.providers.base import AIProvider
from app.ai.providers.mock_provider import MockAIProvider
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.integrations.europe_pmc.client import EuropePmcClient
from app.integrations.rcsb.client import RcsbPdbClient
from app.integrations.uniprot.client import UniProtClient
from app.modules.analytics.service import AnalyticsService
from app.modules.batch.executor import BatchExecutor, ThreadBatchExecutor
from app.modules.batch.service import BatchService
from app.modules.comparisons.service import SequenceComparisonService
from app.modules.dashboard.service import DashboardService
from app.modules.evidence.service import EvidenceService, ExtractionService
from app.modules.literature.service import LiteratureService
from app.modules.proteins.service import ProteinIngestionService, ProteinSearchService
from app.modules.review.service import ReviewService
from app.modules.structures.service import StructureCoordinateService
from app.modules.synthesis.service import SynthesisService
from app.pipelines.ingestion.protein_ingestion import ProteinIngestionPipeline
from app.pipelines.normalization.protein_normalizer import ProteinNormalizer
from app.repositories.comparison_repository import SequenceComparisonRepository
from app.repositories.dossier_repository import DossierRepository
from app.repositories.evidence_repository import EvidenceRepository
from app.repositories.protein_repository import ProteinRepository
from app.repositories.publication_repository import PublicationRepository
from app.repositories.structure_repository import StructureRepository


def get_db_session() -> Generator[Session, None, None]:
    yield from get_db()


def get_app_settings() -> Settings:
    return get_settings()


def get_ai_provider() -> AIProvider:
    """Resolve the configured AI provider from environment settings."""
    settings = get_settings()
    if settings.ai_provider.lower() == "agnes":
        return AgnesProvider(
            model=settings.agnes_model,
            api_base_url=settings.agnes_api_base_url,
            api_key=settings.agnes_api_key,
            timeout_seconds=settings.agnes_timeout_seconds,
        )
    return MockAIProvider(model=settings.agnes_model)


def get_uniprot_client() -> UniProtClient:
    """Build a UniProt client per request (no global mutable HTTP client)."""
    settings = get_settings()
    return UniProtClient(timeout_seconds=settings.http_timeout_seconds)


def get_protein_normalizer() -> ProteinNormalizer:
    """Return the deterministic, stateless protein normalizer."""
    return ProteinNormalizer()


def get_protein_ingestion_pipeline(
    client: UniProtClient = Depends(get_uniprot_client),
    normalizer: ProteinNormalizer = Depends(get_protein_normalizer),
) -> ProteinIngestionPipeline:
    """Compose the P3 retrieval→normalization pipeline from its dependencies."""
    return ProteinIngestionPipeline(client=client, normalizer=normalizer)


def get_protein_ingestion_service(
    db: Session = Depends(get_db_session),
    pipeline: ProteinIngestionPipeline = Depends(get_protein_ingestion_pipeline),
) -> ProteinIngestionService:
    """Build the P2 ingestion service bound to the request session and pipeline."""
    return ProteinIngestionService(session=db, pipeline=pipeline)


def get_protein_repository(db: Session = Depends(get_db_session)) -> ProteinRepository:
    """Build a protein repository bound to the request session."""
    return ProteinRepository(db)


def get_dossier_repository(db: Session = Depends(get_db_session)) -> DossierRepository:
    """Build a dossier repository bound to the request session."""
    return DossierRepository(db)


def get_protein_search_service(
    repository: ProteinRepository = Depends(get_protein_repository),
    pipeline: ProteinIngestionPipeline = Depends(get_protein_ingestion_pipeline),
) -> ProteinSearchService:
    """Build the read-only federated protein search service."""
    return ProteinSearchService(repository=repository, pipeline=pipeline)


def get_rcsb_client() -> RcsbPdbClient:
    """Build an RCSB PDB client per request (no global mutable HTTP client)."""
    settings = get_settings()
    return RcsbPdbClient(timeout_seconds=settings.http_timeout_seconds)


def get_structure_repository(db: Session = Depends(get_db_session)) -> StructureRepository:
    """Build a structure repository bound to the request session."""
    return StructureRepository(db)


def get_structure_coordinate_service(
    db: Session = Depends(get_db_session),
    client: RcsbPdbClient = Depends(get_rcsb_client),
) -> StructureCoordinateService:
    """Compose the structure-coordinate service from its P2/P3 dependencies."""
    return StructureCoordinateService(repository=StructureRepository(db), client=client)


def get_evidence_repository(db: Session = Depends(get_db_session)) -> EvidenceRepository:
    """Build an evidence repository bound to the request session."""
    return EvidenceRepository(db)


def get_dashboard_service(db: Session = Depends(get_db_session)) -> DashboardService:
    """Compose the dashboard summary service from repository aggregates."""
    return DashboardService(
        protein_repository=ProteinRepository(db),
        dossier_repository=DossierRepository(db),
        evidence_repository=EvidenceRepository(db),
        structure_repository=StructureRepository(db),
    )


def get_analytics_service(db: Session = Depends(get_db_session)) -> AnalyticsService:
    """Compose the analytics overview service from repository aggregates."""
    return AnalyticsService(
        protein_repository=ProteinRepository(db),
        dossier_repository=DossierRepository(db),
        evidence_repository=EvidenceRepository(db),
        structure_repository=StructureRepository(db),
    )


# ---------------------------------------------------------------------------
# BL-12: deterministic sequence comparison
# ---------------------------------------------------------------------------
def get_comparison_repository(
    db: Session = Depends(get_db_session),
) -> SequenceComparisonRepository:
    """Build a sequence-comparison repository bound to the request session."""
    return SequenceComparisonRepository(db)


def get_sequence_comparison_service(
    db: Session = Depends(get_db_session),
) -> SequenceComparisonService:
    """Compose the comparison service (reuses the P3 ``SequenceComparer``)."""
    return SequenceComparisonService(session=db)


# ---------------------------------------------------------------------------
# BL-11: human review
# ---------------------------------------------------------------------------
def get_review_service(db: Session = Depends(get_db_session)) -> ReviewService:
    """Build the review service bound to the request session."""
    return ReviewService(session=db)


# ---------------------------------------------------------------------------
# BL-09: evidence-grounded AI synthesis
# ---------------------------------------------------------------------------
def get_synthesis_service(
    db: Session = Depends(get_db_session),
    provider: AIProvider = Depends(get_ai_provider),
) -> SynthesisService:
    """Compose the synthesis service from the existing AI provider abstraction."""
    return SynthesisService(session=db, provider=provider)


# ---------------------------------------------------------------------------
# BL-13: batch processing
# ---------------------------------------------------------------------------
def _build_batch_pipeline() -> ProteinIngestionPipeline:
    """Build a fresh UniProt retrieval→normalization pipeline for a batch run."""
    settings = get_settings()
    return ProteinIngestionPipeline(
        client=UniProtClient(timeout_seconds=settings.http_timeout_seconds),
        normalizer=ProteinNormalizer(),
    )


def get_batch_executor() -> BatchExecutor:
    """Resolve the in-process batch executor (overridable in tests)."""
    return ThreadBatchExecutor(pipeline_factory=_build_batch_pipeline)


def get_batch_service(
    db: Session = Depends(get_db_session),
    executor: BatchExecutor = Depends(get_batch_executor),
) -> BatchService:
    """Compose the batch service with the configured executor."""
    return BatchService(session=db, executor=executor)


# ---------------------------------------------------------------------------
# LIT-1: Europe PMC literature discovery
# ---------------------------------------------------------------------------
def get_europe_pmc_client() -> EuropePmcClient:
    """Build an Europe PMC client per request (no global mutable HTTP client)."""
    settings = get_settings()
    return EuropePmcClient(timeout_seconds=settings.http_timeout_seconds)


def get_publication_repository(db: Session = Depends(get_db_session)) -> PublicationRepository:
    """Build a publication repository bound to the request session."""
    return PublicationRepository(db)


def get_literature_service(
    db: Session = Depends(get_db_session),
    client: EuropePmcClient = Depends(get_europe_pmc_client),
) -> LiteratureService:
    """Compose the LIT-1 literature discovery service."""
    return LiteratureService(session=db, client=client)


# ---------------------------------------------------------------------------
# LIT-3B: deterministic experimental evidence extraction & review
# ---------------------------------------------------------------------------
def get_extraction_service(db: Session = Depends(get_db_session)) -> ExtractionService:
    """Compose the LIT-3B deterministic extraction service."""
    return ExtractionService(session=db)


def get_evidence_service(db: Session = Depends(get_db_session)) -> EvidenceService:
    """Compose the LIT-3B evidence detail and review service."""
    return EvidenceService(session=db)
