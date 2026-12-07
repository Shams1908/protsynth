"""Pydantic schemas for Construct entities."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ConstructRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    protein_id: str
    construct_name: str
    sequence: str | None = None
    start_residue: int | None = None
    end_residue: int | None = None
    mutations: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    expression_host: str | None = None
    experimental_conditions: dict[str, Any] = Field(default_factory=dict)
    reported_outcome: str | None = None
    source_publication_id: str | None = None
    created_at: datetime
