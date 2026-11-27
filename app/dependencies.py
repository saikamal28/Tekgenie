from dataclasses import dataclass
from uuid import UUID
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session, selectinload
from app.core.config import settings
from app.database.session import get_db
from app.models.identity import User, UserRole
from app.models.security import RefreshToken
from app.core.security import hash_token

bearer = HTTPBearer(auto_error=False)

@dataclass
class AuthContext:
    user: User
    roles: list[str]

def get_current_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> AuthContext:
    unauthorized = HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired access token", headers={"WWW-Authenticate": "Bearer"})
    if not credentials:
        raise unauthorized
    try:
        payload = jwt.decode(credentials.credentials, settings.SECRET_KEY, algorithms=["HS256"])
        if payload.get("type") != "access":
            raise unauthorized
        user_id = UUID(payload["sub"])
        org_id = UUID(payload["org"])
    except (JWTError, ValueError, KeyError, TypeError):
        raise unauthorized
    user = db.query(User).options(selectinload(User.roles).selectinload(UserRole.role)).filter(
        User.id == user_id, User.organization_id == org_id, User.is_active.is_(True)
    ).first()
    if not user or not user.organization.is_active:
        raise unauthorized
    roles = [ur.role.name for ur in user.roles]
    return AuthContext(user=user, roles=roles)

def require_roles(*allowed: str):
    def dependency(ctx: AuthContext = Depends(get_current_context)) -> AuthContext:
        if not any(role in ctx.roles for role in allowed):
            raise HTTPException(status_code=403, detail="You do not have permission to perform this action")
        return ctx
    return dependency

def record_audit(db: Session, *, organization_id, actor_user_id, action: str, resource_type: str, resource_id=None, details=None, ip_address=None):
    from app.models.security import AuditLog
    row = AuditLog(
        organization_id=organization_id, actor_user_id=actor_user_id,
        action=action, resource_type=resource_type, resource_id=str(resource_id) if resource_id else None,
        details=details or {}, ip_address=ip_address
    )
    db.add(row)
    return row
