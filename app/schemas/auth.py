from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field, ConfigDict
import re

PASSWORD_POLICY_MESSAGE = "Password must be 8–12 characters and include uppercase, lowercase, number, and special character."

def validate_password_policy(value: str) -> str:
    if not re.fullmatch(r"(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,12}", value):
        raise ValueError(PASSWORD_POLICY_MESSAGE)
    return value

class LoginRequest(BaseModel):
    # Authentication verifies the submitted password against the stored hash.
    # New-password complexity rules belong to activation/change-password flows.
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)
    organization_slug: str | None = Field(default=None, max_length=100)

class UserPublic(BaseModel):
    id: UUID
    organization_id: UUID
    email: EmailStr
    full_name: str
    is_active: bool
    is_verified: bool
    roles: list[str]
    model_config = ConfigDict(from_attributes=True)

class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserPublic

class RefreshRequest(BaseModel):
    refresh_token: str

class MessageResponse(BaseModel):
    message: str
