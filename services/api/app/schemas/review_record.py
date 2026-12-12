"""Pydantic schemas for ReviewRecord entities."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.domain.enums import ReviewRecordType, ReviewStatus


class ReviewRecordRead(BaseModel):
    """One append-only entry in a finding's review audit trail."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    entity_type: str
    entity_id: str
    reviewer: str
    review_status: ReviewStatus
    previous_status: ReviewStatus | None = None
    record_type: ReviewRecordType = ReviewRecordType.DECISION
    review_notes: str | None = None
    reviewed_at: datetime