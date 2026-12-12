"""Pydantic schemas for Dossier and DossierEvidence entities."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.domain.enums import DossierStatus


class DossierCreate(BaseModel):
    protein_id: str
    research_question: str = Field(..., min_length=1)
    status: DossierStatus = DossierStatus.OPEN


class DossierRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    protein_id: str
    research_question: str
    status: DossierStatus
    created_at: datetime
    updated_at: datetime


class DossierEvidenceCreate(BaseModel):
    """Input linking one evidence record into a dossier's evidence set."""

    dossier_id: str
    evidence_id: str


class DossierEvidenceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    dossier_id: str
    evidence_id: str
    created_at: datetime


class DossierDetailRead(DossierRead):
    """A dossier plus its stable evidence links (references, not fabricated claims)."""

    evidence: list[DossierEvidenceRead] = Field(default_factory=list)
