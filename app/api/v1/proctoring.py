from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, case
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.dependencies import AuthContext, require_roles
from app.models.product import ExamAttempt, ProctorSession, ProctorEvent
from app.models.identity import User
from app.models.candidates import Exam
from app.schemas.product import EventIn

router = APIRouter(tags=["Phase 6 - Proctoring"])


@router.post("/candidate/proctor/sessions/{attempt_id}/events", status_code=201)
def ingest_event(
    attempt_id: UUID,
    payload: EventIn,
    ctx: AuthContext = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    attempt = db.query(ExamAttempt).filter_by(
        id=attempt_id,
        organization_id=ctx.user.organization_id,
        candidate_user_id=ctx.user.id,
        status="in_progress",
    ).first()
    if not attempt:
        raise HTTPException(404, "Active exam attempt not found")
    session = db.query(ProctorSession).filter_by(
        attempt_id=attempt.id,
        organization_id=ctx.user.organization_id,
        status="active",
    ).first()
    if not session:
        raise HTTPException(404, "Active proctor session not found")
    event = ProctorEvent(
        organization_id=ctx.user.organization_id,
        session_id=session.id,
        event_type=payload.event_type,
        severity=payload.severity,
        details=payload.details,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return {"event_id": str(event.id), "status": "recorded", "occurred_at": event.occurred_at}


@router.get("/admin/proctor/sessions")
def list_proctor_sessions(
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ProctorSession, User, ExamAttempt, Exam)
        .join(User, User.id == ProctorSession.candidate_user_id)
        .join(ExamAttempt, ExamAttempt.id == ProctorSession.attempt_id)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .filter(ProctorSession.organization_id == ctx.user.organization_id)
        .order_by(ProctorSession.started_at.desc())
        .limit(200)
        .all()
    )
    output = []
    for session, user, attempt, exam in rows:
        event_stats = db.query(
            func.count(ProctorEvent.id),
            func.sum(case((func.lower(ProctorEvent.severity).in_(("high", "critical")), 1), else_=0)),
            func.max(ProctorEvent.occurred_at),
        ).filter(
            ProctorEvent.organization_id == ctx.user.organization_id,
            ProctorEvent.session_id == session.id,
        ).one()
        event_count = int(event_stats[0] or 0)
        high_count = int(event_stats[1] or 0)
        output.append({
            "id": str(session.id),
            "attempt_id": str(session.attempt_id),
            "candidate_user_id": str(session.candidate_user_id),
            "candidate_name": user.full_name,
            "candidate_email": user.email,
            "exam_id": str(exam.id),
            "exam_title": exam.title,
            "exam_code": exam.code,
            "attempt_status": attempt.status,
            "status": session.status,
            "started_at": session.started_at,
            "ended_at": session.ended_at,
            "event_count": event_count,
            "high_severity_events": high_count,
            "latest_event_at": event_stats[2],
            "flagged": high_count > 0,
        })
    return output


@router.get("/admin/proctor/sessions/{session_id}/events")
def list_session_events(
    session_id: UUID,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    session = db.query(ProctorSession).filter_by(
        id=session_id,
        organization_id=ctx.user.organization_id,
    ).first()
    if not session:
        raise HTTPException(404, "Proctor session not found")
    rows = (
        db.query(ProctorEvent)
        .filter_by(session_id=session_id, organization_id=ctx.user.organization_id)
        .order_by(ProctorEvent.occurred_at.desc())
        .all()
    )
    return [{
        "id": str(event.id),
        "event_type": event.event_type,
        "severity": event.severity,
        "details": event.details,
        "occurred_at": event.occurred_at,
    } for event in rows]
