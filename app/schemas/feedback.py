from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field, ConfigDict


class FeedbackCreateIn(BaseModel):
    exam_id: UUID | None = None
    topic: str = Field(min_length=2, max_length=120)
    rating: int = Field(ge=1, le=5)
    message: str = Field(min_length=3, max_length=5000)


class FeedbackStatusIn(BaseModel):
    status: str = Field(pattern="^(open|reviewed)$")


class FeedbackOut(BaseModel):
    id: UUID
    candidate_user_id: UUID | None
    candidate_name: str | None = None
    candidate_email: str | None = None
    exam_id: UUID | None
    exam_title: str | None = None
    topic: str
    rating: int
    message: str
    status: str
    reviewed_at: datetime | None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
