
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, ConfigDict


class ExamCreateIn(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    code: str = Field(min_length=2, max_length=60)
    duration_minutes: int = Field(default=60, ge=1, le=600)
    scheduled_at: datetime | None = None
    pass_percentage: float = Field(default=40, ge=0, le=100)


class ExamUpdateIn(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=180)
    duration_minutes: int | None = Field(default=None, ge=1, le=600)
    scheduled_at: datetime | None = None
    pass_percentage: float | None = Field(default=None, ge=0, le=100)


class ExamOut(BaseModel):
    id: UUID
    title: str
    code: str
    status: str
    duration_minutes: int
    scheduled_at: datetime | None
    candidate_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class QuestionCreateIn(BaseModel):
    subject: str = Field(min_length=1, max_length=120)
    topic: str | None = None
    prompt: str = Field(min_length=5)
    question_type: str = Field(default="mcq", pattern="^mcq$")
    options: list[dict] = Field(min_length=2, max_length=10)
    correct_answer: dict
    explanation: str | None = None
    difficulty: str = Field(default="easy", pattern="^(easy|medium|hard)$")
    marks: float = Field(default=1, gt=0, le=100)


class QuestionUpdateIn(BaseModel):
    subject: str | None = Field(default=None, min_length=1, max_length=120)
    topic: str | None = Field(default=None, max_length=160)
    prompt: str | None = Field(default=None, min_length=5)
    question_type: str | None = Field(default=None, pattern="^mcq$")
    options: list[dict] | None = Field(default=None, min_length=2, max_length=10)
    correct_answer: dict | None = None
    explanation: str | None = None
    difficulty: str | None = Field(default=None, pattern="^(easy|medium|hard)$")
    marks: float | None = Field(default=None, gt=0, le=100)
    is_active: bool | None = None


class QuestionOut(BaseModel):
    id: UUID
    subject: str
    topic: str | None
    prompt: str
    question_type: str
    options: list[dict]
    correct_answer: dict
    explanation: str | None = None
    difficulty: str
    marks: float
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class AttachQuestionIn(BaseModel):
    question_id: UUID
    position: int = Field(default=1, ge=1)
    marks_override: float | None = Field(default=None, gt=0)


class AnswerIn(BaseModel):
    answer: dict


class StartAttemptOut(BaseModel):
    attempt_id: UUID
    exam_id: UUID
    started_at: datetime
    expires_at: datetime
    questions: list[dict]


class EventIn(BaseModel):
    event_type: str = Field(min_length=2, max_length=60)
    severity: str = "low"
    details: dict = Field(default_factory=dict)


class ResultOut(BaseModel):
    id: UUID
    attempt_id: UUID
    exam_id: UUID
    candidate_user_id: UUID
    scored_marks: float
    total_marks: float
    percentage: float
    outcome: str
    published_at: datetime | None

    model_config = ConfigDict(from_attributes=True)
