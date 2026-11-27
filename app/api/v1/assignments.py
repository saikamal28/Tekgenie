from datetime import datetime, timezone
from uuid import UUID
from pydantic import BaseModel, Field, model_validator
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from app.database.session import get_db
from app.dependencies import AuthContext, require_roles, record_audit
from app.models.candidates import CandidateProfile, Exam, ExamCandidate, CandidateNotification
from app.models.identity import User
from app.models.product import ExamAttempt
from app.core.config import settings
from app.core.email import send_email

router = APIRouter(tags=["Multi-exam assignments and notifications"])

class BulkAssignmentIn(BaseModel):
    exam_ids: list[UUID] = Field(min_length=1, max_length=30)
    available_from: datetime | None = None
    available_until: datetime | None = None
    attempt_limit: int = Field(default=1, ge=1, le=5)
    notify_email: bool = True
    notify_in_app: bool = True

    @model_validator(mode="after")
    def validate_window(self):
        if self.available_from and self.available_until and self.available_until <= self.available_from:
            raise ValueError("Available until must be later than available from")
        if len(set(self.exam_ids)) != len(self.exam_ids):
            raise ValueError("Select each examination only once per assignment request")
        return self


class AssignmentUpdateIn(BaseModel):
    available_from: datetime | None = None
    available_until: datetime | None = None
    attempt_limit: int | None = Field(default=None, ge=1, le=5)
    status: str | None = Field(default=None, pattern="^(assigned|cancelled)$")

    @model_validator(mode="after")
    def validate_window(self):
        if self.available_from and self.available_until and self.available_until <= self.available_from:
            raise ValueError("Available until must be later than available from")
        return self

def _dt(value):
    return value.isoformat() if value else None


def _assignment_payload(db: Session, row: ExamCandidate):
    attempts = db.query(ExamAttempt).filter(ExamAttempt.assignment_id == row.id).order_by(ExamAttempt.started_at.desc()).all()
    return {
        "assignment_id": str(row.id), "exam_id": str(row.exam_id), "exam_title": row.exam.title,
        "exam_code": row.exam.code, "exam_status": row.exam.status,
        "duration_minutes": row.exam.duration_minutes, "total_attempts": len(attempts),
        "attempt_limit": row.attempt_limit, "attempts_remaining": max(0, row.attempt_limit-len(attempts)),
        "available_from": _dt(row.available_from), "available_until": _dt(row.available_until),
        "assigned_at": _dt(row.assigned_at), "status": row.status,
        "attempts": [{"attempt_id": str(a.id), "status": a.status, "started_at": _dt(a.started_at), "submitted_at": _dt(a.submitted_at), "percentage": float(a.percentage or 0)} for a in attempts]
    }


@router.post("/admin/candidates/{candidate_user_id}/assign-exams", status_code=201)
def assign_exams(candidate_user_id: UUID, payload: BulkAssignmentIn, request: Request,
                 ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    org_id = ctx.user.organization_id
    candidate = db.query(CandidateProfile).options(joinedload(CandidateProfile.user)).filter(
        CandidateProfile.organization_id == org_id, CandidateProfile.user_id == candidate_user_id
    ).first()
    if not candidate:
        raise HTTPException(404, "Candidate not found in this organization")
    exams = db.query(Exam).filter(Exam.organization_id == org_id, Exam.id.in_(payload.exam_ids)).all()
    if len(exams) != len(payload.exam_ids):
        raise HTTPException(404, "One or more examinations were not found in this organization")
    not_assignable = [e.title for e in exams if e.status != "published"]
    if not_assignable:
        raise HTTPException(409, f"Publish these examinations before assigning: {', '.join(not_assignable)}")
    created = []
    for exam in exams:
        row = ExamCandidate(
            organization_id=org_id, exam_id=exam.id, candidate_user_id=candidate_user_id,
            assigned_by_user_id=ctx.user.id, available_from=payload.available_from or exam.scheduled_at,
            available_until=payload.available_until, attempt_limit=payload.attempt_limit,
            status="assigned", email_notification_sent=False, in_app_notification_sent=False
        )
        db.add(row); db.flush()
        start = row.available_from.isoformat() if row.available_from else "When the examination becomes available"
        end = row.available_until.isoformat() if row.available_until else "No separate deadline configured"
        message = f"{exam.title} has been assigned to you. Available from: {start}. Deadline: {end}. Duration: {exam.duration_minutes} minutes. Attempts allowed: {row.attempt_limit}. Sign in to your TekGenie candidate portal to view instructions and start."
        notification = CandidateNotification(
            organization_id=org_id, candidate_user_id=candidate_user_id, assignment_id=row.id,
            notification_type="exam_assigned", title=f"New examination assigned: {exam.title}", message=message
        )
        if payload.notify_in_app:
            db.add(notification); row.in_app_notification_sent = True
        created.append((row, exam, notification if payload.notify_in_app else None))
    record_audit(db, organization_id=org_id, actor_user_id=ctx.user.id, action="candidate.exams.assign",
                 resource_type="candidate", resource_id=candidate_user_id,
                 details={"exam_ids": [str(x) for x in payload.exam_ids], "assignment_count": len(created)},
                 ip_address=request.client.host if request.client else None)
    db.commit()
    email_results = []
    if payload.notify_email:
        portal_url = settings.FRONTEND_BASE_URL.rstrip("/") + "/"
        for row, exam, _ in created:
            try:
                start = row.available_from.strftime("%d %b %Y, %I:%M %p UTC") if row.available_from else "As announced in your portal"
                end = row.available_until.strftime("%d %b %Y, %I:%M %p UTC") if row.available_until else "Not specified"
                text_body = (f"Hello {candidate.user.full_name},\n\nA new examination has been assigned to your TekGenie Proctor account.\n\n"
                    f"Examination: {exam.title}\nCode: {exam.code}\nDuration: {exam.duration_minutes} minutes\n"
                    f"Available from: {start}\nDeadline: {end}\nAttempts allowed: {row.attempt_limit}\n\n"
                    f"Sign in to your secure candidate portal: {portal_url}\n\nTekGenie Proctor Team")
                html_body = f"<p>Hello {candidate.user.full_name},</p><p>A new examination has been assigned to your TekGenie Proctor account.</p><ul><li><b>Examination:</b> {exam.title}</li><li><b>Code:</b> {exam.code}</li><li><b>Duration:</b> {exam.duration_minutes} minutes</li><li><b>Available from:</b> {start}</li><li><b>Deadline:</b> {end}</li><li><b>Attempts allowed:</b> {row.attempt_limit}</li></ul><p><a href=\"{portal_url}\">Open candidate portal</a></p><p>TekGenie Proctor Team</p>"
                send_email(to_email=candidate.user.email, subject=f"New examination assigned: {exam.title}", text_body=text_body, html_body=html_body)
                actually_sent = settings.EMAIL_MODE.strip().lower() == "gmail"
                row.email_notification_sent = actually_sent
                if actually_sent and payload.notify_in_app:
                    db.query(CandidateNotification).filter(CandidateNotification.assignment_id == row.id).update({"email_sent_at": datetime.now(timezone.utc)})
                email_results.append({"assignment_id": str(row.id), "sent": actually_sent, "delivery_mode": settings.EMAIL_MODE})
            except Exception as exc:
                email_results.append({"assignment_id": str(row.id), "sent": False, "reason": str(exc)[:240]})
        db.commit()
    return {"created": len(created), "assignments": [_assignment_payload(db, row) for row, _, _ in created],
            "email_notifications": email_results, "in_app_notifications": bool(payload.notify_in_app)}


@router.get("/admin/candidates/{candidate_user_id}/assignments")
def admin_candidate_assignments(candidate_user_id: UUID, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    candidate = db.query(CandidateProfile).filter_by(organization_id=ctx.user.organization_id, user_id=candidate_user_id).first()
    if not candidate: raise HTTPException(404, "Candidate not found")
    rows = db.query(ExamCandidate).options(joinedload(ExamCandidate.exam)).filter_by(
        organization_id=ctx.user.organization_id, candidate_user_id=candidate_user_id
    ).order_by(ExamCandidate.assigned_at.desc()).all()
    payloads = [_assignment_payload(db, row) for row in rows]
    return {"items": payloads, "total": len(payloads), "assigned_count": sum(1 for x in payloads if x["status"] == "assigned"),
            "completed_count": sum(1 for x in payloads if any(a["status"] == "submitted" for a in x["attempts"])),
            "upcoming_count": sum(1 for x in payloads if x["status"] == "assigned" and x["attempts_remaining"] > 0)}


@router.patch("/admin/assignments/{assignment_id}")
def update_assignment(assignment_id: UUID, payload: AssignmentUpdateIn, request: Request, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    row = db.query(ExamCandidate).options(joinedload(ExamCandidate.exam)).filter_by(id=assignment_id, organization_id=ctx.user.organization_id).first()
    if not row: raise HTTPException(404, "Assignment not found")
    if row.status != "assigned": raise HTTPException(409, "Only active assignments can be changed")
    changes = payload.model_dump(exclude_unset=True)
    if "available_from" in changes: row.available_from = changes["available_from"]
    if "available_until" in changes: row.available_until = changes["available_until"]
    if "attempt_limit" in changes and changes["attempt_limit"] is not None:
        limit = int(changes["attempt_limit"])
        if not 1 <= limit <= 5: raise HTTPException(422, "Attempt limit must be between 1 and 5")
        used = db.query(ExamAttempt).filter_by(assignment_id=row.id).count()
        if limit < used: raise HTTPException(409, "Attempt limit cannot be lower than attempts already used")
        row.attempt_limit = limit
    if changes.get("status") == "cancelled":
        if db.query(ExamAttempt).filter_by(assignment_id=row.id, status="in_progress").first():
            raise HTTPException(409, "Cannot cancel an assignment with an active attempt")
        row.status = "cancelled"
    if "available_from" in changes or "available_until" in changes or changes.get("status") == "cancelled":
        title = f"Examination assignment updated: {row.exam.title}"
        message = (f"Your assignment for {row.exam.title} was cancelled." if row.status == "cancelled" else
                   f"The schedule for {row.exam.title} has changed. Available from: {_dt(row.available_from) or 'Immediately'}. Deadline: {_dt(row.available_until) or 'Not specified'}. Sign in to your candidate portal for details.")
        db.add(CandidateNotification(organization_id=ctx.user.organization_id, candidate_user_id=row.candidate_user_id,
             assignment_id=row.id, notification_type="exam_cancelled" if row.status == "cancelled" else "exam_schedule_changed", title=title, message=message))
        candidate = db.query(User).filter_by(id=row.candidate_user_id, organization_id=ctx.user.organization_id).first()
        if candidate:
            portal = settings.FRONTEND_BASE_URL.rstrip("/") + "/"
            try:
                send_email(to_email=candidate.email, subject=title, text_body=message + "\n\nCandidate portal: " + portal,
                           html_body=f"<p>{message}</p><p><a href=\"{portal}\">Open candidate portal</a></p>")
            except Exception:
                # Keep the in-app notification and audit record even if SMTP is unavailable.
                pass
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="candidate.assignment.update", resource_type="exam_assignment", resource_id=row.id, details=changes, ip_address=request.client.host if request.client else None)
    db.commit(); db.refresh(row)
    return _assignment_payload(db, row)


@router.post("/admin/assignments/{assignment_id}/resend-notification")
def resend_assignment_notification(assignment_id: UUID, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    row = db.query(ExamCandidate).options(joinedload(ExamCandidate.exam)).filter_by(id=assignment_id, organization_id=ctx.user.organization_id).first()
    if not row: raise HTTPException(404, "Assignment not found")
    candidate = db.query(User).filter_by(id=row.candidate_user_id, organization_id=ctx.user.organization_id).first()
    if not candidate: raise HTTPException(404, "Candidate not found")
    start = row.available_from.isoformat() if row.available_from else "Immediately"
    end = row.available_until.isoformat() if row.available_until else "Not specified"
    portal = settings.FRONTEND_BASE_URL.rstrip("/") + "/"
    text_body = f"Hello {candidate.full_name},\n\nReminder: {row.exam.title} is assigned to your TekGenie account. Available from: {start}. Deadline: {end}. Duration: {row.exam.duration_minutes} minutes. Attempts: {row.attempt_limit}.\n\nOpen your candidate portal: {portal}"
    html_body = f"<p>Hello {candidate.full_name},</p><p>{row.exam.title} is assigned to your TekGenie account.</p><p>Available from: {start}<br>Deadline: {end}<br>Duration: {row.exam.duration_minutes} minutes<br>Attempts: {row.attempt_limit}</p><p><a href=\"{portal}\">Open candidate portal</a></p>"
    try:
        send_email(to_email=candidate.email, subject=f"Examination details: {row.exam.title}", text_body=text_body, html_body=html_body)
    except Exception as exc:
        raise HTTPException(502, f"Email delivery failed: {str(exc)[:180]}")
    delivered = settings.EMAIL_MODE.strip().lower() == "gmail"
    db.add(CandidateNotification(organization_id=ctx.user.organization_id, candidate_user_id=row.candidate_user_id, assignment_id=row.id, notification_type="exam_assignment_resent", title=f"Examination details: {row.exam.title}", message=text_body, email_sent_at=datetime.now(timezone.utc) if delivered else None))
    row.email_notification_sent = delivered
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="candidate.assignment.notification_resend", resource_type="exam_assignment", resource_id=row.id)
    db.commit()
    return {"email_sent": delivered, "delivery_mode": settings.EMAIL_MODE, "message": "Email queued to console output" if not delivered else "Email sent"}


@router.get("/admin/reports/assignment-summary")
def assignment_summary(ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    rows = db.query(ExamCandidate).filter_by(organization_id=ctx.user.organization_id).all()
    ids = [r.id for r in rows]
    attempts = db.query(ExamAttempt).filter(ExamAttempt.organization_id == ctx.user.organization_id, ExamAttempt.assignment_id.in_(ids)).all() if ids else []
    by_assignment = {}
    for attempt in attempts: by_assignment.setdefault(attempt.assignment_id, []).append(attempt)
    return {"total_assignments": len(rows), "active_assignments": sum(1 for r in rows if r.status == "assigned"),
            "cancelled_assignments": sum(1 for r in rows if r.status == "cancelled"),
            "completed_assignments": sum(1 for r in rows if any(a.status == "submitted" for a in by_assignment.get(r.id, []))),
            "total_attempts": len(attempts), "in_progress_attempts": sum(1 for a in attempts if a.status == "in_progress"),
            "submitted_attempts": sum(1 for a in attempts if a.status == "submitted")}


@router.get("/candidate/notifications")
def candidate_notifications(ctx: AuthContext = Depends(require_roles("candidate")), db: Session = Depends(get_db)):
    rows = db.query(CandidateNotification).filter_by(organization_id=ctx.user.organization_id, candidate_user_id=ctx.user.id).order_by(CandidateNotification.created_at.desc()).limit(100).all()
    return [{"id": str(x.id), "type": x.notification_type, "title": x.title, "message": x.message, "read": x.read_at is not None, "created_at": _dt(x.created_at)} for x in rows]


@router.post("/candidate/notifications/{notification_id}/read")
def mark_notification_read(notification_id: UUID, ctx: AuthContext = Depends(require_roles("candidate")), db: Session = Depends(get_db)):
    row = db.query(CandidateNotification).filter_by(id=notification_id, organization_id=ctx.user.organization_id, candidate_user_id=ctx.user.id).first()
    if not row: raise HTTPException(404, "Notification not found")
    row.read_at = datetime.now(timezone.utc); db.commit()
    return {"message": "Notification marked as read"}
