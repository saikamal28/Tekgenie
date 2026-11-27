from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session, selectinload
from app.database.session import get_db
from app.models.identity import User, UserRole, Organization
from app.models.candidates import CandidateProfile
from app.models.security import RefreshToken
from app.schemas.auth import LoginRequest, TokenResponse, RefreshRequest, MessageResponse, validate_password_policy
from app.dependencies import AuthContext, get_current_context, record_audit
from app.core.config import settings
from app.core.security import verify_password, hash_password, create_access_token, create_refresh_token, hash_token

router = APIRouter(prefix="/auth", tags=["Authentication"])

def public_user(user: User, roles: list[str]) -> dict:
    return {
        "id": str(user.id), "organization_id": str(user.organization_id),
        "email": user.email, "full_name": user.full_name,
        "is_active": user.is_active, "is_verified": user.is_verified, "roles": roles
    }

def issue_tokens(db: Session, user: User, roles: list[str], request: Request) -> TokenResponse:
    raw_refresh = create_refresh_token()
    refresh_row = RefreshToken(
        user_id=user.id, token_hash=hash_token(raw_refresh),
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        user_agent=request.headers.get("user-agent", "")[:500],
        ip_address=request.client.host if request.client else None
    )
    db.add(refresh_row)
    access = create_access_token(user_id=str(user.id), organization_id=str(user.organization_id), roles=roles)
    db.commit()
    return TokenResponse(
        access_token=access, refresh_token=raw_refresh,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=public_user(user, roles)
    )

@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    query = db.query(User).options(selectinload(User.roles).selectinload(UserRole.role)).join(Organization).filter(
        User.email == payload.email.lower()
    )
    if payload.organization_slug:
        query = query.filter(Organization.slug == payload.organization_slug)
    matches = query.all()
    if len(matches) > 1:
        raise HTTPException(status_code=400, detail="This email exists in multiple organizations. Supply organization_slug.")
    user = matches[0] if matches else None
    if not user or not user.is_active or not user.organization.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    roles = [ur.role.name for ur in user.roles if ur.role.name in ("admin", "candidate")]

    if not roles:
        raise HTTPException(status_code=403, detail="No role is assigned to this account")

    # Role is determined by the authenticated account, never selected by the client.
    # Admin takes precedence for legacy multi-role accounts.
    selected_role = "admin" if "admin" in roles else "candidate"

    if selected_role == "candidate":
        candidate_profile = db.query(CandidateProfile).filter(
            CandidateProfile.user_id == user.id,
            CandidateProfile.organization_id == user.organization_id,
        ).first()

        if (
            not candidate_profile
            or candidate_profile.profile_status != "active"
            or not user.is_verified
        ):
            raise HTTPException(
                status_code=403,
                detail="Candidate invitation must be accepted before login",
            )
    record_audit(db, organization_id=user.organization_id, actor_user_id=user.id,
                 action="auth.login", resource_type="user", resource_id=user.id,
                 ip_address=request.client.host if request.client else None)
    return issue_tokens(db, user, roles, request)

@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    row = db.query(RefreshToken).filter(RefreshToken.token_hash == hash_token(payload.refresh_token)).first()
    now = datetime.now(timezone.utc)
    if not row or row.revoked_at is not None or row.expires_at <= now:
        raise HTTPException(status_code=401, detail="Refresh token is invalid or expired")
    user = db.query(User).options(selectinload(User.roles).selectinload(UserRole.role)).filter(
        User.id == row.user_id, User.is_active.is_(True)
    ).first()
    if not user or not user.organization.is_active:
        raise HTTPException(status_code=401, detail="Account is inactive")
    roles = [ur.role.name for ur in user.roles if ur.role.name in ("admin", "candidate")]
    if not roles:
        raise HTTPException(status_code=403, detail="This account role is no longer supported")
    if "candidate" in roles and "admin" not in roles:
        candidate_profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == user.id, CandidateProfile.organization_id == user.organization_id).first()
        if not candidate_profile or candidate_profile.profile_status != "active" or not user.is_verified:
            raise HTTPException(status_code=403, detail="Candidate invitation must be accepted before login")
    row.revoked_at = now
    roles = [ur.role.name for ur in user.roles]
    return issue_tokens(db, user, roles, request)

@router.post("/logout", response_model=MessageResponse)
def logout(payload: RefreshRequest, ctx: AuthContext = Depends(get_current_context), db: Session = Depends(get_db)):
    row = db.query(RefreshToken).filter(
        RefreshToken.user_id == ctx.user.id,
        RefreshToken.token_hash == hash_token(payload.refresh_token),
        RefreshToken.revoked_at.is_(None)
    ).first()
    if row:
        row.revoked_at = datetime.now(timezone.utc)
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id,
                 action="auth.logout", resource_type="user", resource_id=ctx.user.id)
    db.commit()
    return MessageResponse(message="Logged out successfully")

@router.get("/me")
def me(ctx: AuthContext = Depends(get_current_context)):
    return public_user(ctx.user, ctx.roles)



class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=12)

    @field_validator("new_password")
    @classmethod
    def password_meets_policy(cls, value: str) -> str:
        return validate_password_policy(value)


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    ctx: AuthContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, ctx.user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if verify_password(payload.new_password, ctx.user.password_hash):
        raise HTTPException(status_code=400, detail="New password must be different from the current password")

    ctx.user.password_hash = hash_password(payload.new_password)
    now = datetime.now(timezone.utc)
    # Revoke all active sessions after a credential change; the user must sign in again.
    db.query(RefreshToken).filter(
        RefreshToken.user_id == ctx.user.id, RefreshToken.revoked_at.is_(None)
    ).update({RefreshToken.revoked_at: now}, synchronize_session=False)
    record_audit(
        db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id,
        action="auth.password_changed", resource_type="user", resource_id=ctx.user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return MessageResponse(message="Password changed successfully. Please sign in again.")


@router.get("/permissions")
def permissions(ctx: AuthContext = Depends(get_current_context), db: Session = Depends(get_db)):
    from app.models.identity import RolePermission
    from app.models.identity import Permission
    rows = db.query(Permission.code).join(
        RolePermission, Permission.id == RolePermission.permission_id
    ).filter(RolePermission.role_id.in_([ur.role_id for ur in ctx.user.roles])).distinct().all()
    return {"roles": ctx.roles, "permissions": [row[0] for row in rows]}
