import csv
import io
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile, File
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_
from app.database.session import get_db
from app.dependencies import AuthContext, require_roles, record_audit
from app.models.identity import User, Role, UserRole
from app.models.candidates import Department, CandidateProfile, Exam, ExamCandidate, CandidateInvitation
from app.models.product import ExamAttempt, ExamResult
from app.schemas.candidates import (DepartmentCreate, DepartmentOut, CandidateCreate, CandidateUpdate,
    CandidateOut, CandidateListOut, ExamCreate, ExamOut, AssignExamRequest, CsvImportOut, CandidatePasswordResetIn)
from app.core.security import hash_password, hash_token
from app.core.config import settings
from app.core.email import send_email
from html import escape

router = APIRouter(prefix="/admin", tags=["Candidate Management"])

def _candidate_payload(db: Session, profile: CandidateProfile) -> dict:
    user = profile.user
    dept = profile.department
    assignments = db.query(ExamCandidate).options(joinedload(ExamCandidate.exam)).filter(
        ExamCandidate.organization_id == profile.organization_id,
        ExamCandidate.candidate_user_id == profile.user_id
    ).all()
    return {
        "user_id": user.id, "candidate_code": profile.candidate_code,
        "full_name": user.full_name, "email": user.email, "mobile": profile.mobile,
        "department_id": profile.department_id, "department_name": dept.name if dept else None,
        "profile_status": profile.profile_status, "is_active": user.is_active,
        "is_verified": user.is_verified, "created_at": profile.created_at,
        "assigned_exams": [{"assignment_id": str(a.id), "exam_id": str(a.exam_id), "title": a.exam.title, "code": a.exam.code, "status": a.status, "available_from": a.available_from, "available_until": a.available_until, "attempt_limit": a.attempt_limit} for a in assignments],
        "assigned_exam_count": len(assignments)
    }

def _get_candidate(db: Session, org_id: UUID, user_id: UUID) -> CandidateProfile:
    profile = db.query(CandidateProfile).options(joinedload(CandidateProfile.user), joinedload(CandidateProfile.department)).filter(
        CandidateProfile.organization_id == org_id, CandidateProfile.user_id == user_id
    ).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Candidate not found")
    return profile

def _department_for_org(db: Session, org_id: UUID, department_id: UUID | None):
    if department_id is None:
        return None
    dept = db.query(Department).filter(Department.id == department_id, Department.organization_id == org_id, Department.is_active.is_(True)).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found in this organization")
    return dept

@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    return db.query(Department).filter(Department.organization_id == ctx.user.organization_id, Department.is_active.is_(True)).order_by(Department.name).all()

@router.post("/departments", response_model=DepartmentOut, status_code=201)
def create_department(payload: DepartmentCreate, request: Request, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    name = payload.name.strip()
    if db.query(Department).filter(Department.organization_id == ctx.user.organization_id, Department.name.ilike(name)).first():
        raise HTTPException(status_code=409, detail="Department already exists")
    row = Department(organization_id=ctx.user.organization_id, name=name, description=payload.description)
    db.add(row)
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="admin.department.create", resource_type="department", details={"name": name}, ip_address=request.client.host if request.client else None)
    db.commit(); db.refresh(row)
    return row

@router.get("/candidates", response_model=CandidateListOut)
def list_candidates(
    page: int = Query(1, ge=1),
    page_size: int = Query(100, ge=1, le=500),
    search: str | None = Query(default=None),
    status: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """List candidates for the authenticated admin's organization."""
    query = (
        db.query(CandidateProfile)
        .join(CandidateProfile.user)
        .options(
            joinedload(CandidateProfile.user),
            joinedload(CandidateProfile.department),
        )
        .filter(CandidateProfile.organization_id == ctx.user.organization_id)
    )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                User.full_name.ilike(term),
                User.email.ilike(term),
                CandidateProfile.candidate_code.ilike(term),
            )
        )

    if status and status.lower() != "all":
        query = query.filter(CandidateProfile.profile_status == status.lower())

    total = query.count()
    profiles = (
        query.order_by(CandidateProfile.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return {
        "items": [_candidate_payload(db, profile) for profile in profiles],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("/candidates", response_model=CandidateOut, status_code=201)
def create_candidate(payload: CandidateCreate, request: Request, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    org_id = ctx.user.organization_id
    email = payload.email.lower()
    code = payload.candidate_code.strip().upper()
    if db.query(User).filter(User.organization_id == org_id, User.email == email).first():
        raise HTTPException(status_code=409, detail="Email already exists in this organization")
    if db.query(CandidateProfile).filter(CandidateProfile.organization_id == org_id, CandidateProfile.candidate_code == code).first():
        raise HTTPException(status_code=409, detail="Candidate ID already exists in this organization")
    dept = _department_for_org(db, org_id, payload.department_id)
    role = db.query(Role).filter(Role.name == "candidate").first()
    if not role:
        raise HTTPException(status_code=500, detail="Candidate role is not configured. Run the seed command.")
    user = User(organization_id=org_id, email=email, full_name=payload.full_name.strip(), password_hash=hash_password(payload.password), is_active=True, is_verified=False)
    db.add(user); db.flush()
    db.add(UserRole(user_id=user.id, role_id=role.id))
    profile = CandidateProfile(user_id=user.id, organization_id=org_id, candidate_code=code, mobile=payload.mobile, department_id=dept.id if dept else None, profile_status="invited")
    db.add(profile)
    if payload.exam_id:
        exam = db.query(Exam).filter(Exam.id == payload.exam_id, Exam.organization_id == org_id, Exam.status.in_(["draft", "published"])).first()
        if not exam: raise HTTPException(status_code=404, detail="Assignable exam not found")
        db.add(ExamCandidate(organization_id=org_id, exam_id=exam.id, candidate_user_id=user.id, assigned_by_user_id=ctx.user.id))
    record_audit(db, organization_id=org_id, actor_user_id=ctx.user.id, action="admin.candidate.create", resource_type="candidate", resource_id=user.id, details={"candidate_code": code, "email": email}, ip_address=request.client.host if request.client else None)
    db.commit()
    return _candidate_payload(db, _get_candidate(db, org_id, user.id))

@router.get("/candidates/{user_id}", response_model=CandidateOut)
def get_candidate(user_id: UUID, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    return _candidate_payload(db, _get_candidate(db, ctx.user.organization_id, user_id))

@router.patch("/candidates/{user_id}", response_model=CandidateOut)
def update_candidate(user_id: UUID, payload: CandidateUpdate, request: Request, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    profile = _get_candidate(db, ctx.user.organization_id, user_id)
    changes = payload.model_dump(exclude_unset=True)

    if "full_name" in changes and changes["full_name"] is not None:
        profile.user.full_name = changes.pop("full_name").strip()

    if "email" in changes and changes["email"] is not None:
        email = str(changes.pop("email")).strip().lower()
        duplicate = db.query(User).filter(
            User.organization_id == ctx.user.organization_id,
            User.email == email,
            User.id != user_id,
        ).first()
        if duplicate:
            raise HTTPException(status_code=409, detail="Email already exists in this organization")
        profile.user.email = email

    if "department_id" in changes:
        _department_for_org(db, ctx.user.organization_id, changes["department_id"])

    # A candidate has one current assignment in this edit form. Keep previous
    # assignment rows for audit/history and mark them as reassigned.
    exam_id_supplied = "exam_id" in changes
    exam_id = changes.pop("exam_id", None)
    if exam_id_supplied:
        current_assignments = db.query(ExamCandidate).filter(
            ExamCandidate.organization_id == ctx.user.organization_id,
            ExamCandidate.candidate_user_id == user_id,
            ExamCandidate.status == "assigned",
        ).all()
        if exam_id is None:
            for assignment in current_assignments:
                assignment.status = "unassigned"
        else:
            exam = db.query(Exam).filter(
                Exam.id == exam_id,
                Exam.organization_id == ctx.user.organization_id,
                Exam.status.in_(["draft", "published"]),
            ).first()
            if not exam:
                raise HTTPException(status_code=404, detail="Assignable exam not found")
            existing_target = db.query(ExamCandidate).filter(
                ExamCandidate.organization_id == ctx.user.organization_id,
                ExamCandidate.exam_id == exam.id,
                ExamCandidate.candidate_user_id == user_id,
            ).first()
            for assignment in current_assignments:
                if assignment.exam_id != exam.id:
                    assignment.status = "reassigned"
            if existing_target:
                existing_target.status = "assigned"
                existing_target.assigned_by_user_id = ctx.user.id
                existing_target.assigned_at = datetime.now(timezone.utc)
            else:
                db.add(ExamCandidate(
                    organization_id=ctx.user.organization_id,
                    exam_id=exam.id,
                    candidate_user_id=user_id,
                    assigned_by_user_id=ctx.user.id,
                ))

    for key, value in changes.items():
        if key == "is_active":
            profile.user.is_active = value
            if value and "profile_status" not in changes:
                profile.profile_status = "active"
            elif not value and "profile_status" not in changes:
                profile.profile_status = "suspended"
        else:
            setattr(profile, key, value)

    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="admin.candidate.update", resource_type="candidate", resource_id=user_id, details={"fields": list(payload.model_fields_set)}, ip_address=request.client.host if request.client else None)
    db.commit()
    return _candidate_payload(db, _get_candidate(db, ctx.user.organization_id, user_id))

@router.delete("/candidates/{user_id}")
def deactivate_candidate(user_id: UUID, request: Request, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    profile = _get_candidate(db, ctx.user.organization_id, user_id)
    profile.user.is_active = False
    profile.profile_status = "suspended"
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="admin.candidate.deactivate", resource_type="candidate", resource_id=user_id, ip_address=request.client.host if request.client else None)
    db.commit()
    return {"message": "Candidate deactivated"}

@router.post("/candidates/{user_id}/assign-exam", status_code=201)
def assign_exam(user_id: UUID, payload: AssignExamRequest, request: Request, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    profile = _get_candidate(db, ctx.user.organization_id, user_id)
    exam = db.query(Exam).filter(Exam.id == payload.exam_id, Exam.organization_id == ctx.user.organization_id, Exam.status.in_(["draft", "published"])).first()
    if not exam: raise HTTPException(status_code=404, detail="Assignable exam not found")
    exists = db.query(ExamCandidate).filter(
        ExamCandidate.organization_id == ctx.user.organization_id,
        ExamCandidate.exam_id == exam.id,
        ExamCandidate.candidate_user_id == user_id,
    ).first()
    if exists:
        if exists.status == "assigned":
            raise HTTPException(status_code=409, detail="Candidate is already assigned to this exam")
        exists.status = "assigned"
        exists.assigned_by_user_id = ctx.user.id
        exists.assigned_at = datetime.now(timezone.utc)
        assignment = exists
    else:
        assignment = ExamCandidate(organization_id=ctx.user.organization_id, exam_id=exam.id, candidate_user_id=user_id, assigned_by_user_id=ctx.user.id)
        db.add(assignment)
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="admin.candidate.assign_exam", resource_type="exam_candidate", resource_id=assignment.id, details={"exam_id": str(exam.id), "candidate_code": profile.candidate_code}, ip_address=request.client.host if request.client else None)
    db.commit()
    return {"message": "Exam assigned", "assignment_id": str(assignment.id), "exam_id": str(exam.id), "candidate_user_id": str(user_id)}

@router.post("/candidates/{user_id}/reset-password")
def reset_candidate_password(
    user_id: UUID,
    payload: CandidatePasswordResetIn,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    profile = _get_candidate(db, ctx.user.organization_id, user_id)
    profile.user.password_hash = hash_password(payload.new_password)
    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="admin.candidate.password_reset",
        resource_type="candidate",
        resource_id=user_id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return {"message": "Candidate password reset successfully"}


@router.delete("/candidates/{user_id}/permanent")
def permanently_delete_candidate(
    user_id: UUID,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    profile = _get_candidate(db, ctx.user.organization_id, user_id)
    has_attempts = db.query(ExamAttempt.id).filter(
        ExamAttempt.organization_id == ctx.user.organization_id,
        ExamAttempt.candidate_user_id == user_id,
    ).first()
    has_results = db.query(ExamResult.id).filter(
        ExamResult.organization_id == ctx.user.organization_id,
        ExamResult.candidate_user_id == user_id,
    ).first()
    if has_attempts or has_results:
        raise HTTPException(
            status_code=409,
            detail="This candidate has examination history. Disable the account instead of permanently deleting it.",
        )
    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="admin.candidate.delete",
        resource_type="candidate",
        resource_id=user_id,
        details={"candidate_code": profile.candidate_code},
        ip_address=request.client.host if request.client else None,
    )
    db.delete(profile.user)
    db.commit()
    return {"message": "Candidate permanently deleted"}


@router.post("/candidates/{user_id}/invite", status_code=201)
def invite_candidate(
    user_id: UUID,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """
    Create a single-use candidate invitation.

    EMAIL_MODE=console prints the activation URL in the backend terminal.
    EMAIL_MODE=gmail sends the invitation using configured Gmail SMTP.
    Only the token hash is stored in PostgreSQL. The raw token is never
    returned in the API response.
    """
    profile = _get_candidate(db, ctx.user.organization_id, user_id)

    if profile.user.is_verified:
        raise HTTPException(
            status_code=409,
            detail="This candidate account is already activated.",
        )

    raw_token = secrets.token_urlsafe(48)
    now = datetime.now(timezone.utc)

    # Revoke any previous invitation that has not been accepted or revoked.
    db.query(CandidateInvitation).filter(
        CandidateInvitation.organization_id == ctx.user.organization_id,
        CandidateInvitation.candidate_user_id == user_id,
        CandidateInvitation.accepted_at.is_(None),
        CandidateInvitation.revoked_at.is_(None),
    ).update(
        {CandidateInvitation.revoked_at: now},
        synchronize_session=False,
    )

    expires_at = now + timedelta(days=7)

    invitation = CandidateInvitation(
        organization_id=ctx.user.organization_id,
        candidate_user_id=user_id,
        token_hash=hash_token(raw_token),
        expires_at=expires_at,
    )
    db.add(invitation)
    db.flush()

    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="admin.candidate.invite",
        resource_type="candidate_invitation",
        resource_id=invitation.id,
        details={"candidate_code": profile.candidate_code},
        ip_address=request.client.host if request.client else None,
    )

    # Persist the invitation before attempting delivery.
    db.commit()

    frontend_base_url = settings.FRONTEND_BASE_URL.rstrip("/")
    activation_url = f"{frontend_base_url}/activate?token={raw_token}"

    candidate_name = profile.user.full_name or "Candidate"
    safe_name = escape(candidate_name)
    safe_url = escape(activation_url, quote=True)

    text_body = f"""Hello {candidate_name},

You have been invited to activate your TekGenie Proctor account.

Open this link to set your password and activate your account:
{activation_url}

This invitation expires in 7 days and can only be used once.

If you were not expecting this invitation, please ignore this message.

Regards,
TekGenie Proctor Team
"""

    html_body = f"""<html>
  <body>
    <p>Hello {safe_name},</p>
    <p>You have been invited to activate your TekGenie Proctor account.</p>
    <p>
      <a href="{safe_url}">Activate your account</a>
    </p>
    <p>This invitation expires in 7 days and can only be used once.</p>
    <p>If you were not expecting this invitation, please ignore this message.</p>
    <p>Regards,<br />TekGenie Proctor Team</p>
  </body>
</html>
"""

    # In console mode this prints the activation link in the backend terminal.
    # In Gmail mode it sends an actual email.
    try:
        send_email(
            to_email=profile.user.email,
            subject="Activate your TekGenie Proctor account",
            text_body=text_body,
            html_body=html_body,
        )
    except Exception as exc:
        # The invitation row has already been committed. A retry will revoke this
        # unused invitation and create a fresh token before attempting delivery.
        raise HTTPException(
            status_code=502,
            detail="Candidate invitation was created, but email delivery failed. Check SMTP settings and retry the invitation.",
        ) from exc

    delivery_mode = settings.EMAIL_MODE.strip().lower()
    email_sent = delivery_mode == "gmail"

    return {
        "invitation_id": str(invitation.id),
        "candidate_user_id": str(user_id),
        "expires_at": expires_at,
        "email_sent": email_sent,
        "delivery_mode": delivery_mode,
        "message": (
            "Invitation created. No email was sent because console mode is enabled; use the activation URL printed in the backend terminal."
            if delivery_mode == "console"
            else "Invitation email sent successfully."
        ),
    }


@router.post("/candidates/import-csv", response_model=CsvImportOut)
async def import_candidates_csv(request: Request, file: UploadFile = File(...), ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Upload a .csv file")
    raw = await file.read()
    if len(raw) > 2_000_000: raise HTTPException(status_code=413, detail="CSV file must be 2 MB or smaller")
    try:
        text = raw.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))
        required = {"full_name", "email", "candidate_code", "password"}
        if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
            raise HTTPException(status_code=422, detail="CSV headers must include full_name,email,candidate_code,password; optional: mobile,department")
        role = db.query(Role).filter(Role.name == "candidate").first()
        if not role:
            raise HTTPException(status_code=500, detail="Candidate role is not configured. Run the seed command.")
        created = 0; skipped = 0; errors = []
        for line, row in enumerate(reader, start=2):
            try:
                with db.begin_nested():
                    name = (row.get("full_name") or "").strip(); email = (row.get("email") or "").strip().lower(); code = (row.get("candidate_code") or "").strip().upper(); password = row.get("password") or ""
                    if not name or not email or not code or len(password) < 12:
                        raise ValueError("full_name, email, candidate_code and password (12+ chars) are required")
                    if db.query(User).filter(User.organization_id == ctx.user.organization_id, User.email == email).first() or db.query(CandidateProfile).filter(CandidateProfile.organization_id == ctx.user.organization_id, CandidateProfile.candidate_code == code).first():
                        skipped += 1; errors.append(f"Line {line}: duplicate email or candidate_code"); continue
                    dept = None
                    dept_name = (row.get("department") or "").strip()
                    if dept_name:
                        dept = db.query(Department).filter(Department.organization_id == ctx.user.organization_id, Department.name.ilike(dept_name), Department.is_active.is_(True)).first()
                        if not dept: raise ValueError(f"department '{dept_name}' does not exist; create it first")
                    user = User(organization_id=ctx.user.organization_id, email=email, full_name=name, password_hash=hash_password(password), is_active=True, is_verified=False)
                    db.add(user); db.flush(); db.add(UserRole(user_id=user.id, role_id=role.id))
                    db.add(CandidateProfile(user_id=user.id, organization_id=ctx.user.organization_id, candidate_code=code, mobile=(row.get("mobile") or "").strip() or None, department_id=dept.id if dept else None, profile_status="invited"))
                    db.flush()
                    created += 1
            except Exception as exc:
                errors.append(f"Line {line}: {str(exc)}")
        record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="admin.candidate.csv_import", resource_type="candidate", details={"created": created, "skipped": skipped, "errors": len(errors)}, ip_address=request.client.host if request.client else None)
        db.commit()
        return CsvImportOut(created=created, skipped=skipped, errors=errors)
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="CSV must be UTF-8 encoded")
