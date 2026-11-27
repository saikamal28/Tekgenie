from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field, ConfigDict

class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=12, max_length=128)
    role: str = Field(pattern="^(admin|candidate)$")

class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    is_active: bool | None = None
    role: str | None = Field(default=None, pattern="^(admin|candidate)$")

class UserAdminOut(BaseModel):
    id: UUID
    organization_id: UUID
    email: EmailStr
    full_name: str
    is_active: bool
    is_verified: bool
    created_at: datetime
    roles: list[str]
    model_config = ConfigDict(from_attributes=True)

class UserListOut(BaseModel):
    items: list[UserAdminOut]
    total: int
    page: int
    page_size: int

class DashboardOut(BaseModel):
    total_users: int
    active_users: int
    inactive_users: int
    total_admins: int
    total_candidates: int

    active_exams: int = 0
    completed_exams: int = 0
    average_score: float = 0
    highest_score: float = 0
    highest_scorer: str | None = None
    lowest_score: float = 0
    todays_exams: int = 0
    online_candidates: int = 0
    warnings_24h: int = 0
    cheating_flags: int = 0
    results_per_day: list[dict] = Field(default_factory=list)
    average_score_by_exam: list[dict] = Field(default_factory=list)

class SettingUpdate(BaseModel):
    value: dict

class SettingOut(BaseModel):
    key: str
    value: dict
    updated_at: datetime

class AuditLogOut(BaseModel):
    id: UUID
    actor_user_id: UUID | None
    actor_name: str | None = None
    actor_email: str | None = None
    action: str
    resource_type: str
    resource_id: str | None
    details: dict
    ip_address: str | None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
