"""Typed contracts for UniProt integration (Vertical Slice 1)."""

from typing import Any, Protocol

from pydantic import BaseModel, Field


class UniProtEntryPayload(BaseModel):
    """Typed representation of a raw UniProtKB protein entry."""

    primary_accession: str
    protein_name: str
    organism_name: str | None = None
    sequence: str | None = None
    gene_names: list[str] = Field(default_factory=list)
    raw_annotations: dict[str, Any] = Field(default_factory=dict)
    source: str = "uniprot"


class UniProtIntegrationProtocol(Protocol):
    """Contract for deterministic UniProt retrieval."""

    async def fetch_by_accession(self, accession: str) -> UniProtEntryPayload | None:
        """Fetch a single UniProt entry by accession; return None if not found."""
        ...

    async def search_entries(
        self, query: str, organism: str | None = None, limit: int = 20
    ) -> list[UniProtEntryPayload]:
        """Search UniProtKB by free-text query and optional organism filter."""
        ...
