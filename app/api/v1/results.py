import csv
import io
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, case
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.dependencies import AuthContext, require_roles
from app.models.product import ExamResult, ExamAttempt, ProctorSession, ProctorEvent
from app.models.identity import User
from app.models.candidates import Exam, CandidateProfile

router = APIRouter(tags=["Phase 7 - Results and Reports"])


@router.get("/admin/results")
def list_results(
    exam_id: UUID | None = None,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    query = (
        db.query(ExamResult, User, ExamAttempt, Exam, CandidateProfile)
        .join(User, User.id == ExamResult.candidate_user_id)
        .join(ExamAttempt, ExamAttempt.id == ExamResult.attempt_id)
        .join(Exam, Exam.id == ExamResult.exam_id)
        .outerjoin(CandidateProfile, CandidateProfile.user_id == User.id)
        .filter(ExamResult.organization_id == ctx.user.organization_id)
        .filter(ExamAttempt.status == "submitted")
    )
    if exam_id:
        query = query.filter(ExamResult.exam_id == exam_id)
    rows = query.order_by(ExamResult.created_at.desc()).limit(500).all()
    return [{
        "result_id": str(result.id),
        "attempt_id": str(result.attempt_id),
        "exam_id": str(result.exam_id),
        "exam_title": exam.title,
        "candidate_user_id": str(user.id),
        "candidate_code": profile.candidate_code if profile else None,
        "candidate_name": user.full_name,
        "email": user.email,
        "score": float(result.scored_marks),
        "total_marks": float(result.total_marks),
        "percentage": float(result.percentage),
        "outcome": result.outcome,
        "submitted_at": attempt.submitted_at,
        "published_at": result.published_at,
        "publication_status": "published" if result.published_at else "pending",
    } for result, user, attempt, exam, profile in rows]


@router.post("/admin/results/{result_id}/publish")
def publish_result(
    result_id: UUID,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    result = db.query(ExamResult).filter_by(
        id=result_id, organization_id=ctx.user.organization_id
    ).first()
    if not result:
        raise HTTPException(404, "Result not found")
    if result.published_at is None:
        result.published_at = func.now()
        db.commit()
        db.refresh(result)
    return {"result_id": str(result.id), "published": True, "published_at": result.published_at}


@router.get("/admin/results/{result_id}")
def result_detail(
    result_id: UUID,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    result = db.query(ExamResult).filter_by(
        id=result_id,
        organization_id=ctx.user.organization_id,
    ).first()
    if not result:
        raise HTTPException(404, "Result not found")
    return {
        "id": str(result.id),
        "attempt_id": str(result.attempt_id),
        "exam_id": str(result.exam_id),
        "candidate_user_id": str(result.candidate_user_id),
        "scored_marks": float(result.scored_marks),
        "total_marks": float(result.total_marks),
        "percentage": float(result.percentage),
        "outcome": result.outcome,
        "published_at": result.published_at,
    }


@router.get("/admin/reports/summary")
def report_summary(
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    org_id = ctx.user.organization_id
    result_stats = db.query(
        func.count(ExamResult.id),
        func.avg(ExamResult.percentage),
        func.sum(case((func.lower(ExamResult.outcome) == "pass", 1), else_=0)),
        func.sum(case((func.lower(ExamResult.outcome) == "fail", 1), else_=0)),
    ).filter(ExamResult.organization_id == org_id).one()

    total_candidates = db.query(func.count(CandidateProfile.user_id)).filter(
        CandidateProfile.organization_id == org_id
    ).scalar() or 0
    total_exams = db.query(func.count(Exam.id)).filter(Exam.organization_id == org_id).scalar() or 0
    total_attempts = db.query(func.count(ExamAttempt.id)).filter(ExamAttempt.organization_id == org_id).scalar() or 0
    in_progress = db.query(func.count(ExamAttempt.id)).filter(
        ExamAttempt.organization_id == org_id,
        func.lower(ExamAttempt.status) == "in_progress",
    ).scalar() or 0
    candidates_with_attempts = db.query(func.count(func.distinct(ExamAttempt.candidate_user_id))).filter(
        ExamAttempt.organization_id == org_id
    ).scalar() or 0
    not_started = max(total_candidates - int(candidates_with_attempts), 0)

    total_sessions = db.query(func.count(ProctorSession.id)).filter(
        ProctorSession.organization_id == org_id
    ).scalar() or 0
    flagged_session_ids = (
        db.query(ProctorEvent.session_id)
        .filter(
            ProctorEvent.organization_id == org_id,
            func.lower(ProctorEvent.severity).in_(("high", "critical")),
        )
        .distinct()
        .subquery()
    )
    flagged_sessions = db.query(func.count()).select_from(flagged_session_ids).scalar() or 0
    clean_sessions = max(total_sessions - flagged_sessions, 0)
    integrity_percentage = round((clean_sessions / total_sessions) * 100, 2) if total_sessions else 0.0

    by_exam_rows = (
        db.query(Exam.title, func.count(ExamResult.id), func.avg(ExamResult.percentage))
        .outerjoin(ExamResult, ExamResult.exam_id == Exam.id)
        .filter(Exam.organization_id == org_id)
        .group_by(Exam.id, Exam.title)
        .order_by(func.count(ExamResult.id).desc(), Exam.title.asc())
        .limit(20)
        .all()
    )

    completed = int(result_stats[0] or 0)
    return {
        "completed_attempts": completed,
        "average_percentage": round(float(result_stats[1] or 0), 2),
        "passed": int(result_stats[2] or 0),
        "failed": int(result_stats[3] or 0),
        "total_candidates": int(total_candidates),
        "total_exams": int(total_exams),
        "total_attempts": int(total_attempts),
        "in_progress": int(in_progress),
        "not_started": int(not_started),
        "total_sessions": int(total_sessions),
        "flagged_sessions": int(flagged_sessions),
        "clean_sessions": int(clean_sessions),
        "integrity_percentage": integrity_percentage,
        "results_by_exam": [
            {"exam": title, "attempts": int(count or 0), "average_percentage": round(float(avg or 0), 2)}
            for title, count, avg in by_exam_rows
        ],
    }


@router.get("/admin/reports/results.csv")
def export_results(
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ExamResult, User, Exam)
        .join(User, User.id == ExamResult.candidate_user_id)
        .join(Exam, Exam.id == ExamResult.exam_id)
        .filter(ExamResult.organization_id == ctx.user.organization_id)
        .order_by(ExamResult.created_at.desc())
        .all()
    )
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(["candidate_name", "email", "exam_title", "scored_marks", "total_marks", "percentage", "outcome"])
    for result, user, exam in rows:
        writer.writerow([user.full_name, user.email, exam.title, result.scored_marks, result.total_marks, result.percentage, result.outcome])
    return Response(stream.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=tekgenie-results.csv"})
