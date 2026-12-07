"""Pydantic schemas for ReviewRecord entities."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.common import VerificationStatus


class ReviewRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    entity_type: str
    entity_id: str
    reviewer: str
    review_status: VerificationStatus
    review_notes: str | None = None
    reviewed_at: datetime
