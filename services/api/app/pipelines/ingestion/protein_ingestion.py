"""Coordinate UniProt retrieval and normalization into a ``NormalizedProteinRecord``.

Ownership: P3 — Scientific Integrations & Sequence Processing (P3 Phase 1).

The pipeline layer only *coordinates*: it retrieves a typed UniProt payload
through ``UniProtIntegrationProtocol`` and passes it to
``ProteinNormalizerProtocol``. It performs no HTTP itself, no database access,
and no FastAPI-schema handling, so P2 can reuse it directly from later
orchestration and persistence work.
"""

from __future__ import annotations

from app.integrations.uniprot.schemas import UniProtIntegrationProtocol
from app.pipelines.normalization.protein_normalizer import (
    NormalizedProteinRecord,
    ProteinNormalizer,
    ProteinNormalizerProtocol,
)

__all__ = ["ProteinIngestionPipeline"]


class ProteinIngestionPipeline:
    """Retrieve → normalize pipeline for UniProt proteins."""

    def __init__(
        self,
        client: UniProtIntegrationProtocol,
        normalizer: ProteinNormalizerProtocol | None = None,
    ) -> None:
        self._client = client
        self._normalizer = normalizer or ProteinNormalizer()

    async def ingest_accession(self, accession: str) -> NormalizedProteinRecord | None:
        """Fetch and normalize one accession; ``None`` when the accession is absent."""
        entry = await self._client.fetch_by_accession(accession)
        if entry is None:
            return None
        return self._normalizer.normalize_uniprot_entry(entry)

    async def ingest_search(
        self, query: str, organism: str | None = None, limit: int = 20
    ) -> list[NormalizedProteinRecord]:
        """Search and normalize matching UniProt entries (order preserved)."""
        entries = await self._client.search_entries(query, organism=organism, limit=limit)
        return [self._normalizer.normalize_uniprot_entry(entry) for entry in entries]
