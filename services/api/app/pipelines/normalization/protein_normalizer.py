"""Typed contract for normalizing external protein payloads into ProtSynth domain records."""

from typing import Any, Protocol

from pydantic import BaseModel, Field

from app.integrations.uniprot.schemas import UniProtEntryPayload


class NormalizedProteinRecord(BaseModel):
    """Canonical, validated protein payload ready for ProteinRepository persistence."""

    accession: str
    name: str
    organism: str | None = None
    sequence: str | None = None
    sequence_length: int | None = None
    gene_names: list[str] = Field(default_factory=list)
    annotations: dict[str, Any] = Field(default_factory=dict)
    source: str = "uniprot"


class ProteinNormalizerProtocol(Protocol):
    """Contract for mapping raw UniProt payloads to NormalizedProteinRecord."""

    def normalize_uniprot_entry(self, entry: UniProtEntryPayload) -> NormalizedProteinRecord:
        """Validate sequence via BioPython and normalize metadata without fabricating fields."""
        ...
