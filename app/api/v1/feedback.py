from uuid import UUID
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.dependencies import AuthContext, require_roles, record_audit
from app.models.feedback import CandidateFeedback
from app.models.identity import User
from app.models.candidates import Exam, ExamCandidate
from app.schemas.feedback import FeedbackCreateIn, FeedbackStatusIn

router = APIRouter(tags=["Feedback"])


@router.get("/admin/feedback")
def list_feedback(
    limit: int = Query(100, ge=1, le=250),
    status: str | None = Query(default=None, pattern="^(open|reviewed)$"),
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    query = (
        db.query(CandidateFeedback, User, Exam)
        .outerjoin(User, User.id == CandidateFeedback.candidate_user_id)
        .outerjoin(Exam, Exam.id == CandidateFeedback.exam_id)
        .filter(CandidateFeedback.organization_id == ctx.user.organization_id)
    )
    if status:
        query = query.filter(CandidateFeedback.status == status)
    rows = query.order_by(CandidateFeedback.created_at.desc()).limit(limit).all()
    return [
        {
            "id": str(feedback.id),
            "candidate_user_id": str(feedback.candidate_user_id) if feedback.candidate_user_id else None,
            "candidate_name": user.full_name if user else "Former candidate",
            "candidate_email": user.email if user else None,
            "exam_id": str(feedback.exam_id) if feedback.exam_id else None,
            "exam_title": exam.title if exam else None,
            "topic": feedback.topic,
            "rating": feedback.rating,
            "message": feedback.message,
            "status": feedback.status,
            "reviewed_at": feedback.reviewed_at,
            "created_at": feedback.created_at,
        }
        for feedback, user, exam in rows
    ]


@router.patch("/admin/feedback/{feedback_id}")
def update_feedback_status(
    feedback_id: UUID,
    payload: FeedbackStatusIn,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = db.query(CandidateFeedback).filter_by(
        id=feedback_id,
        organization_id=ctx.user.organization_id,
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Feedback not found")
    row.status = payload.status
    row.reviewed_by_user_id = ctx.user.id if payload.status == "reviewed" else None
    row.reviewed_at = datetime.now(timezone.utc) if payload.status == "reviewed" else None
    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action=f"feedback.{payload.status}",
        resource_type="candidate_feedback",
        resource_id=row.id,
        details={"topic": row.topic},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return {"id": str(row.id), "status": row.status, "reviewed_at": row.reviewed_at}


@router.post("/candidate/feedback", status_code=201)
def submit_candidate_feedback(
    payload: FeedbackCreateIn,
    ctx: AuthContext = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    if payload.exam_id:
        assignment = db.query(ExamCandidate).filter_by(
            organization_id=ctx.user.organization_id,
            exam_id=payload.exam_id,
            candidate_user_id=ctx.user.id,
        ).first()
        if not assignment:
            raise HTTPException(status_code=403, detail="You are not assigned to this examination")
    row = CandidateFeedback(
        organization_id=ctx.user.organization_id,
        candidate_user_id=ctx.user.id,
        exam_id=payload.exam_id,
        topic=payload.topic.strip(),
        rating=payload.rating,
        message=payload.message.strip(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": str(row.id), "status": row.status, "created_at": row.created_at}
