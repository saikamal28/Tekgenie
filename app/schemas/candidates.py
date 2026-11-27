from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field, ConfigDict

class DepartmentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)

class DepartmentOut(BaseModel):
    id: UUID
    name: str
    description: str | None
    is_active: bool
    model_config = ConfigDict(from_attributes=True)

class CandidateCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    candidate_code: str = Field(min_length=2, max_length=60, pattern=r"^[A-Za-z0-9_-]+$")
    password: str = Field(min_length=12, max_length=128)
    mobile: str | None = Field(default=None, max_length=30)
    department_id: UUID | None = None
    exam_id: UUID | None = None

class CandidateUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    email: EmailStr | None = None
    mobile: str | None = Field(default=None, max_length=30)
    department_id: UUID | None = None
    exam_id: UUID | None = None
    profile_status: str | None = Field(default=None, pattern="^(invited|active|suspended)$")
    is_active: bool | None = None

class CandidatePasswordResetIn(BaseModel):
    new_password: str = Field(min_length=12, max_length=128)

class CandidateOut(BaseModel):
    user_id: UUID
    candidate_code: str
    full_name: str
    email: EmailStr
    mobile: str | None
    department_id: UUID | None
    department_name: str | None
    profile_status: str
    is_active: bool
    is_verified: bool
    created_at: datetime
    assigned_exams: list[dict]

class CandidateListOut(BaseModel):
    items: list[CandidateOut]
    total: int
    page: int
    page_size: int

class ExamCreate(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    code: str = Field(min_length=2, max_length=60, pattern=r"^[A-Za-z0-9_-]+$")
    duration_minutes: int = Field(default=60, ge=1, le=600)
    scheduled_at: datetime | None = None
    status: str = Field(default="draft", pattern="^(draft|published)$")

class ExamOut(BaseModel):
    id: UUID
    title: str
    code: str
    status: str
    duration_minutes: int
    scheduled_at: datetime | None
    model_config = ConfigDict(from_attributes=True)

class AssignExamRequest(BaseModel):
    exam_id: UUID

class InvitationOut(BaseModel):
    invitation_id: UUID
    candidate_user_id: UUID
    expires_at: datetime
    invitation_token: str
    message: str

class CsvImportOut(BaseModel):
    created: int
    skipped: int
    errors: list[str]
