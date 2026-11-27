from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from app.schemas.auth import validate_password_policy
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.candidates import CandidateInvitation, CandidateProfile
from app.models.identity import User
from app.core.security import hash_token, hash_password

router = APIRouter(prefix="/invitations", tags=["Candidate Invitations"])

class InvitationAcceptRequest(BaseModel):
    invitation_token: str = Field(min_length=20, max_length=200)
    new_password: str = Field(min_length=8, max_length=12)

    @field_validator("new_password")
    @classmethod
    def password_meets_policy(cls, value: str) -> str:
        return validate_password_policy(value)

@router.post("/accept")
def accept_invitation(payload: InvitationAcceptRequest, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    invitation = db.query(CandidateInvitation).filter(
        CandidateInvitation.token_hash == hash_token(payload.invitation_token)
    ).first()
    if not invitation or invitation.revoked_at is not None or invitation.accepted_at is not None or invitation.expires_at <= now:
        raise HTTPException(status_code=400, detail="Invitation is invalid, expired, or already used")
    user = db.query(User).filter(User.id == invitation.candidate_user_id, User.organization_id == invitation.organization_id, User.is_active.is_(True)).first()
    profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == invitation.candidate_user_id, CandidateProfile.organization_id == invitation.organization_id).first()
    if not user or not profile:
        raise HTTPException(status_code=400, detail="Candidate account is unavailable")
    invitation.accepted_at = now
    user.password_hash = hash_password(payload.new_password)
    user.is_verified = True
    profile.profile_status = "active"
    db.commit()
    return {"message": "Invitation accepted. Candidate account is verified.", "candidate_user_id": str(user.id)}
