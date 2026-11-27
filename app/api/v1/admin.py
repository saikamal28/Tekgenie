
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import func, case, literal_column

from app.database.session import get_db
from app.dependencies import AuthContext, require_roles, record_audit
from app.models.identity import User, Role, UserRole
from app.models.candidates import CandidateProfile, Exam
from app.models.product import ExamResult, ProctorSession, ProctorEvent
from app.models.security import AuditLog, OrganizationSetting
from app.schemas.admin import (
    UserCreate,
    UserUpdate,
    UserListOut,
    UserAdminOut,
    DashboardOut,
    SettingUpdate,
    SettingOut,
    AuditLogOut,
)
from app.core.security import hash_password


router = APIRouter(prefix="/admin", tags=["Admin"])


def user_out(user: User) -> dict:
    return {
        "id": user.id,
        "organization_id": user.organization_id,
        "email": user.email,
        "full_name": user.full_name,
        "is_active": user.is_active,
        "is_verified": user.is_verified,
        "created_at": user.created_at,
        "roles": [ur.role.name for ur in user.roles],
    }


def get_org_user(db: Session, org_id: UUID, user_id: UUID) -> User:
    user = (
        db.query(User)
        .options(selectinload(User.roles).selectinload(UserRole.role))
        .filter(
            User.id == user_id,
            User.organization_id == org_id,
        )
        .first()
    )

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return user


# =====================================================
# ADMIN DASHBOARD
# =====================================================

@router.get("/dashboard", response_model=DashboardOut)
def dashboard(
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Return dashboard metrics calculated from this organization's PostgreSQL records."""

    from datetime import datetime, timedelta, timezone

    organization_id = ctx.user.organization_id

    now = datetime.now(timezone.utc)

    day_start = now.replace(
        hour=0,
        minute=0,
        second=0,
        microsecond=0,
    )

    last_24_hours = now - timedelta(hours=24)

    chart_start = day_start - timedelta(days=6)

    # =================================================
    # IDENTITY METRICS
    # =================================================

    user_query = db.query(User).filter(
        User.organization_id == organization_id
    )

    total_users = user_query.count()

    active_users = user_query.filter(
        User.is_active.is_(True)
    ).count()

    role_counts = {}

    for role_name in ("admin", "candidate"):
        role_counts[role_name] = (
            db.query(func.count(func.distinct(UserRole.user_id)))
            .join(User, User.id == UserRole.user_id)
            .join(Role, Role.id == UserRole.role_id)
            .filter(
                User.organization_id == organization_id,
                Role.name == role_name,
            )
            .scalar()
            or 0
        )

    total_candidates = (
        db.query(func.count(CandidateProfile.user_id))
        .filter(
            CandidateProfile.organization_id == organization_id
        )
        .scalar()
        or 0
    )

    # =================================================
    # EXAMINATION METRICS
    # =================================================

    active_exams = (
        db.query(func.count(Exam.id))
        .filter(
            Exam.organization_id == organization_id,
            func.lower(Exam.status) == "published",
        )
        .scalar()
        or 0
    )

    # Count examinations that have at least one persisted result.
    completed_exams = (
        db.query(func.count(func.distinct(ExamResult.exam_id)))
        .filter(
            ExamResult.organization_id == organization_id
        )
        .scalar()
        or 0
    )

    todays_exams = (
        db.query(func.count(Exam.id))
        .filter(
            Exam.organization_id == organization_id,
            Exam.scheduled_at >= day_start,
            Exam.scheduled_at < day_start + timedelta(days=1),
        )
        .scalar()
        or 0
    )

    # =================================================
    # RESULT SCORE METRICS
    # =================================================

    score_stats = (
        db.query(
            func.count(ExamResult.id),
            func.avg(ExamResult.percentage),
            func.max(ExamResult.percentage),
            func.min(ExamResult.percentage),
        )
        .filter(
            ExamResult.organization_id == organization_id
        )
        .one()
    )

    average_score = round(float(score_stats[1] or 0), 2)

    highest_score = round(float(score_stats[2] or 0), 2)

    lowest_score = round(float(score_stats[3] or 0), 2)

    highest_scorer_row = (
        db.query(User.full_name)
        .join(
            ExamResult,
            ExamResult.candidate_user_id == User.id,
        )
        .filter(
            ExamResult.organization_id == organization_id
        )
        .order_by(
            ExamResult.percentage.desc(),
            ExamResult.created_at.desc(),
        )
        .first()
    )

    highest_scorer = (
        highest_scorer_row[0]
        if highest_scorer_row
        else None
    )

    # =================================================
    # ONLINE CANDIDATES
    # =================================================

    online_candidates = (
        db.query(
            func.count(
                func.distinct(ProctorSession.candidate_user_id)
            )
        )
        .filter(
            ProctorSession.organization_id == organization_id,
            func.lower(ProctorSession.status) == "active",
        )
        .scalar()
        or 0
    )

    # =================================================
    # WARNINGS - LAST 24 HOURS
    # =================================================

    warnings_24h = (
        db.query(func.count(ProctorEvent.id))
        .filter(
            ProctorEvent.organization_id == organization_id,
            ProctorEvent.occurred_at >= last_24_hours,
            func.lower(ProctorEvent.severity).in_(
                ("medium", "high", "critical")
            ),
        )
        .scalar()
        or 0
    )

    # =================================================
    # CHEATING FLAGS
    # =================================================

    flagged_sessions = (
        db.query(ProctorEvent.session_id)
        .filter(
            ProctorEvent.organization_id == organization_id
        )
        .group_by(ProctorEvent.session_id)
        .having(
            func.count(ProctorEvent.id) >= 3
        )
        .subquery()
    )

    cheating_flags = (
        db.query(func.count())
        .select_from(flagged_sessions)
        .scalar()
        or 0
    )

    # =================================================
    # RESULTS PER DAY - LAST 7 CALENDAR DAYS
    # FIX: REUSE THE SAME GROUPING EXPRESSION
    # =================================================

    result_day = func.date_trunc(
        literal_column("'day'"),
        ExamResult.created_at,
    )

    daily_rows = (
        db.query(
            result_day.label("result_day"),
            func.count(ExamResult.id).label("total"),
            func.sum(
                case(
                    (
                        func.lower(ExamResult.outcome) == "pass",
                        1,
                    ),
                    else_=0,
                )
            ).label("passed"),
        )
        .filter(
            ExamResult.organization_id == organization_id,
            ExamResult.created_at >= chart_start,
        )
        .group_by(result_day)
        .order_by(result_day)
        .all()
    )

    daily_map = {
        row.result_day.date().isoformat(): {
            "total": int(row.total or 0),
            "passed": int(row.passed or 0),
        }
        for row in daily_rows
    }

    results_per_day = []

    for offset in range(7):
        date_value = (
            chart_start + timedelta(days=offset)
        ).date()

        values = daily_map.get(
            date_value.isoformat(),
            {
                "total": 0,
                "passed": 0,
            },
        )

        results_per_day.append(
            {
                "day": date_value.strftime("%b %d"),
                "total": values["total"],
                "passed": values["passed"],
            }
        )

    # =================================================
    # AVERAGE SCORE BY EXAM
    # =================================================

    average_rows = (
        db.query(
            Exam.title.label("exam"),
            func.avg(ExamResult.percentage).label("score"),
        )
        .join(
            ExamResult,
            ExamResult.exam_id == Exam.id,
        )
        .filter(
            ExamResult.organization_id == organization_id
        )
        .group_by(
            Exam.id,
            Exam.title,
        )
        .order_by(
            func.avg(ExamResult.percentage).desc()
        )
        .limit(7)
        .all()
    )

    average_score_by_exam = [
        {
            "exam": row.exam,
            "score": round(float(row.score or 0), 2),
        }
        for row in average_rows
    ]

    # =================================================
    # DASHBOARD RESPONSE
    # =================================================

    return DashboardOut(
        total_users=total_users,
        active_users=active_users,
        inactive_users=total_users - active_users,
        total_admins=role_counts["admin"],
        total_candidates=total_candidates,
        active_exams=active_exams,
        completed_exams=completed_exams,
        average_score=average_score,
        highest_score=highest_score,
        highest_scorer=highest_scorer,
        lowest_score=lowest_score,
        todays_exams=todays_exams,
        online_candidates=online_candidates,
        warnings_24h=warnings_24h,
        cheating_flags=cheating_flags,
        results_per_day=results_per_day,
        average_score_by_exam=average_score_by_exam,
    )


# =====================================================
# LIST USERS
# =====================================================

@router.get("/users", response_model=UserListOut)
def list_users(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = None,
    role: str | None = None,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    query = (
        db.query(User)
        .options(selectinload(User.roles).selectinload(UserRole.role))
        .filter(
            User.organization_id == ctx.user.organization_id
        )
    )

    if search:
        term = f"%{search.strip()}%"

        query = query.filter(
            (User.full_name.ilike(term))
            | (User.email.ilike(term))
        )

    if role:
        query = (
            query.join(UserRole)
            .join(Role)
            .filter(Role.name == role.lower())
        )

    total = query.distinct().count()

    rows = (
        query.distinct()
        .order_by(User.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return UserListOut(
        items=[user_out(u) for u in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


# =====================================================
# CREATE USER
# =====================================================

@router.post(
    "/users",
    response_model=UserAdminOut,
    status_code=201,
)
def create_user(
    payload: UserCreate,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    email = payload.email.lower()

    exists = db.query(User).filter(
        User.organization_id == ctx.user.organization_id,
        User.email == email,
    ).first()

    if exists:
        raise HTTPException(
            status_code=409,
            detail="A user with this email already exists in this organization",
        )

    role = db.query(Role).filter(
        Role.name == payload.role
    ).first()

    if not role:
        raise HTTPException(
            status_code=400,
            detail="Unknown role",
        )

    user = User(
        organization_id=ctx.user.organization_id,
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        is_active=True,
        is_verified=False,
    )

    db.add(user)
    db.flush()

    db.add(
        UserRole(
            user_id=user.id,
            role_id=role.id,
        )
    )

    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="admin.user.create",
        resource_type="user",
        resource_id=user.id,
        details={
            "email": email,
            "role": payload.role,
        },
        ip_address=request.client.host if request.client else None,
    )

    db.commit()

    return user_out(
        get_org_user(
            db,
            ctx.user.organization_id,
            user.id,
        )
    )


# =====================================================
# GET USER
# =====================================================

@router.get(
    "/users/{user_id}",
    response_model=UserAdminOut,
)
def get_user(
    user_id: UUID,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    return user_out(
        get_org_user(
            db,
            ctx.user.organization_id,
            user_id,
        )
    )


# =====================================================
# UPDATE USER
# =====================================================

@router.patch(
    "/users/{user_id}",
    response_model=UserAdminOut,
)
def update_user(
    user_id: UUID,
    payload: UserUpdate,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    user = get_org_user(
        db,
        ctx.user.organization_id,
        user_id,
    )

    changes = payload.model_dump(exclude_unset=True)

    new_role = changes.pop("role", None)

    for key, value in changes.items():
        setattr(user, key, value)

    if new_role:
        role = db.query(Role).filter(
            Role.name == new_role
        ).first()

        if not role:
            raise HTTPException(
                status_code=400,
                detail="Unknown role",
            )

        user.roles.clear()

        user.roles.append(
            UserRole(role_id=role.id)
        )

    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="admin.user.update",
        resource_type="user",
        resource_id=user.id,
        details={
            "fields": list(payload.model_fields_set)
        },
        ip_address=request.client.host if request.client else None,
    )

    db.commit()

    return user_out(
        get_org_user(
            db,
            ctx.user.organization_id,
            user.id,
        )
    )


# =====================================================
# DEACTIVATE USER
# =====================================================

@router.delete("/users/{user_id}")
def deactivate_user(
    user_id: UUID,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    user = get_org_user(
        db,
        ctx.user.organization_id,
        user_id,
    )

    if user.id == ctx.user.id:
        raise HTTPException(
            status_code=400,
            detail="You cannot deactivate your own account",
        )

    user.is_active = False

    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="admin.user.deactivate",
        resource_type="user",
        resource_id=user.id,
        ip_address=request.client.host if request.client else None,
    )

    db.commit()

    return {
        "message": "User deactivated"
    }


# =====================================================
# LIST ROLES
# =====================================================

@router.get("/roles")
def list_roles(
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = db.query(Role).order_by(Role.id).all()

    return [
        {
            "id": r.id,
            "name": r.name,
            "description": r.description,
        }
        for r in rows
    ]


# =====================================================
# AUDIT LOGS
# =====================================================

@router.get(
    "/audit-logs",
    response_model=list[AuditLogOut],
)
def list_audit_logs(
    limit: int = Query(50, ge=1, le=200),
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AuditLog, User)
        .outerjoin(User, User.id == AuditLog.actor_user_id)
        .filter(AuditLog.organization_id == ctx.user.organization_id)
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
        .all()
    )

    return [
        {
            "id": str(log.id),
            "actor_user_id": str(log.actor_user_id) if log.actor_user_id else None,
            "actor_name": actor.full_name if actor else "System",
            "actor_email": actor.email if actor else None,
            "action": log.action,
            "resource_type": log.resource_type,
            "resource_id": log.resource_id,
            "details": log.details or {},
            "ip_address": log.ip_address,
            "created_at": log.created_at,
        }
        for log, actor in rows
    ]


# =====================================================
# ORGANIZATION SETTINGS
# =====================================================

@router.get(
    "/settings",
    response_model=list[SettingOut],
)
def get_settings(
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    return (
        db.query(OrganizationSetting)
        .filter(
            OrganizationSetting.organization_id
            == ctx.user.organization_id
        )
        .order_by(OrganizationSetting.key)
        .all()
    )


# =====================================================
# UPDATE ORGANIZATION SETTING
# =====================================================

@router.put(
    "/settings/{key}",
    response_model=SettingOut,
)
def update_setting(
    key: str,
    payload: SettingUpdate,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = (
        db.query(OrganizationSetting)
        .filter(
            OrganizationSetting.organization_id
            == ctx.user.organization_id,
            OrganizationSetting.key == key,
        )
        .first()
    )

    if row:
        row.value = payload.value
    else:
        row = OrganizationSetting(
            organization_id=ctx.user.organization_id,
            key=key,
            value=payload.value,
        )
        db.add(row)

    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="admin.settings.update",
        resource_type="organization_setting",
        resource_id=key,
        ip_address=request.client.host if request.client else None,
    )

    db.commit()
    db.refresh(row)

    return row
