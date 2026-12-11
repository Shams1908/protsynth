"""Typed payload contracts for RCSB PDB coordinate retrieval (P3).

These DTOs sit inside the scientific integration boundary. P2 maps them into
API response schemas; the raw external identifier is carried separately from any
internal ProtSynth UUID.
"""

from __future__ import annotations

from datetime import datetime
from typing import Protocol

from pydantic import BaseModel, Field


class RcsbCoordinatesPayload(BaseModel):
    """Coordinates retrieved from RCSB PDB for one PDB entry."""

    pdb_id: str = Field(..., description="External RCSB PDB identifier.")
    format: str = Field(default="pdb", description="Coordinate serialization format.")
    coordinates: str = Field(..., min_length=1, description="Raw coordinate file text.")
    source_name: str = Field(default="rcsb")
    source_identifier: str
    source_url: str | None = None
    retrieved_at: datetime


class RcsbCoordinatesProtocol(Protocol):
    """Interface for retrieving coordinates for a PDB entry."""

    async def fetch_coordinates(self, pdb_id: str) -> RcsbCoordinatesPayload | None:
        """Return coordinates for ``pdb_id``, or ``None`` when the entry is absent."""
        ...