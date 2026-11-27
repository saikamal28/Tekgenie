from datetime import datetime,timedelta,timezone
from uuid import UUID
from fastapi import APIRouter,Depends,HTTPException
from sqlalchemy.orm import Session,joinedload
from app.database.session import get_db
from app.dependencies import AuthContext,require_roles
from app.models.candidates import Exam,ExamCandidate
from app.models.product import ExamQuestion,Question,ExamAttempt,AttemptAnswer,ExamResult,ProctorSession
from app.schemas.product import AnswerIn,StartAttemptOut

router=APIRouter(prefix="/candidate/exams",tags=["Phase 5 - Examination Engine"])
def candidate_assignment(db,org,user_id,exam_id):
    return db.query(ExamCandidate).filter_by(organization_id=org,exam_id=exam_id,candidate_user_id=user_id,status="assigned").order_by(ExamCandidate.assigned_at.desc()).first()

def attempt_deadline(db, attempt):
    deadline = attempt.started_at + timedelta(seconds=attempt.time_limit_seconds)
    if attempt.assignment_id:
        assignment = db.query(ExamCandidate).filter_by(id=attempt.assignment_id, organization_id=attempt.organization_id).first()
        if assignment and assignment.available_until:
            close = assignment.available_until
            close = close.replace(tzinfo=timezone.utc) if close.tzinfo is None else close
            if close.astimezone(timezone.utc) < deadline:
                deadline = close.astimezone(timezone.utc)
    return deadline

@router.get("")
def assigned_exams(ctx:AuthContext=Depends(require_roles("candidate")),db:Session=Depends(get_db)):
    rows=db.query(ExamCandidate).options(joinedload(ExamCandidate.exam)).filter(
        ExamCandidate.organization_id==ctx.user.organization_id,
        ExamCandidate.candidate_user_id==ctx.user.id
    ).order_by(ExamCandidate.assigned_at.desc()).all()
    output=[]
    for row in rows:
        attempts=db.query(ExamAttempt).filter(ExamAttempt.assignment_id==row.id).order_by(ExamAttempt.started_at.desc()).all()
        attempt=attempts[0] if attempts else None
        output.append({"assignment_id":str(row.id),"exam_id":str(row.exam.id),"title":row.exam.title,"code":row.exam.code,
          "status":row.exam.status,"duration_minutes":row.exam.duration_minutes,"scheduled_at":row.available_from or row.exam.scheduled_at,
          "available_until":row.available_until,"pass_percentage":float(row.exam.pass_percentage or 0),
          "assignment_status":row.status,"attempt_status":attempt.status if attempt else "not_started",
          "attempt_id":str(attempt.id) if attempt else None,"attempt_limit":row.attempt_limit,
          "attempts_used":len(attempts),"attempts_remaining":max(0,row.attempt_limit-len(attempts))})
    return output

@router.post("/assignments/{assignment_id}/start",response_model=StartAttemptOut)
def start_assigned_exam(assignment_id:UUID,ctx:AuthContext=Depends(require_roles("candidate")),db:Session=Depends(get_db)):
    assignment=db.query(ExamCandidate).filter_by(id=assignment_id,organization_id=ctx.user.organization_id,candidate_user_id=ctx.user.id,status="assigned").first()
    if not assignment: raise HTTPException(404,"Assigned examination not found")
    exam=db.query(Exam).filter_by(id=assignment.exam_id,organization_id=ctx.user.organization_id,status="published").first()
    if not exam: raise HTTPException(404,"Published examination not found")
    now=datetime.now(timezone.utc)
    opens=assignment.available_from or exam.scheduled_at
    closes=assignment.available_until
    if opens:
        opens=opens.replace(tzinfo=timezone.utc) if opens.tzinfo is None else opens
        if now < opens.astimezone(timezone.utc): raise HTTPException(409,f"Examination opens at {opens.isoformat()}.")
    if closes:
        closes=closes.replace(tzinfo=timezone.utc) if closes.tzinfo is None else closes
        if now >= closes.astimezone(timezone.utc): raise HTTPException(409,"The examination availability window has closed.")
    existing=db.query(ExamAttempt).filter_by(assignment_id=assignment.id,status="in_progress").first()
    if existing: attempt=existing
    else:
        used=db.query(ExamAttempt).filter_by(assignment_id=assignment.id).count()
        if used >= assignment.attempt_limit: raise HTTPException(409,"You have used all attempts allowed for this assignment.")
        links=db.query(ExamQuestion).options(joinedload(ExamQuestion.question)).filter_by(exam_id=exam.id,organization_id=ctx.user.organization_id).order_by(ExamQuestion.position).all()
        if not links: raise HTTPException(400,"Exam has no questions")
        total=sum(float(link.marks_override or link.question.marks) for link in links)
        attempt=ExamAttempt(organization_id=ctx.user.organization_id,exam_id=exam.id,candidate_user_id=ctx.user.id,assignment_id=assignment.id,time_limit_seconds=exam.duration_minutes*60,total_marks=total)
        db.add(attempt); db.flush(); db.add(ProctorSession(organization_id=ctx.user.organization_id,attempt_id=attempt.id,candidate_user_id=ctx.user.id)); db.commit(); db.refresh(attempt)
    expires=attempt.started_at+timedelta(seconds=attempt.time_limit_seconds)
    if closes:
        close_utc=closes.astimezone(timezone.utc)
        if close_utc < expires: expires=close_utc
    links=db.query(ExamQuestion).options(joinedload(ExamQuestion.question)).filter_by(exam_id=exam.id,organization_id=ctx.user.organization_id).order_by(ExamQuestion.position).all()
    questions=[{"question_id":str(x.question.id),"prompt":x.question.prompt,"question_type":x.question.question_type,"options":x.question.options,"marks":float(x.marks_override or x.question.marks),"position":x.position} for x in links]
    return StartAttemptOut(attempt_id=attempt.id,exam_id=exam.id,started_at=attempt.started_at,expires_at=expires,questions=questions)

@router.post("/{exam_id}/start",response_model=StartAttemptOut)
def start_exam(exam_id:UUID,ctx:AuthContext=Depends(require_roles("candidate")),db:Session=Depends(get_db)):
    # Backward-compatible URL: resolve the candidate's latest active assignment
    # and apply the same assignment-specific schedule and attempt controls.
    assignment=candidate_assignment(db,ctx.user.organization_id,ctx.user.id,exam_id)
    if not assignment: raise HTTPException(404,"Published assigned exam not found")
    return start_assigned_exam(assignment.id,ctx,db)

@router.put("/attempts/{attempt_id}/answers/{question_id}")
def save_answer(attempt_id:UUID,question_id:UUID,payload:AnswerIn,ctx:AuthContext=Depends(require_roles("candidate")),db:Session=Depends(get_db)):
    attempt=db.query(ExamAttempt).filter_by(id=attempt_id,organization_id=ctx.user.organization_id,candidate_user_id=ctx.user.id,status="in_progress").first()
    if not attempt:raise HTTPException(404,"Active attempt not found")
    if datetime.now(timezone.utc)>attempt_deadline(db,attempt):raise HTTPException(409,"Exam time has expired; submit the attempt")
    link=db.query(ExamQuestion).filter_by(exam_id=attempt.exam_id,question_id=question_id,organization_id=ctx.user.organization_id).first()
    if not link:raise HTTPException(404,"Question does not belong to this exam")
    row=db.query(AttemptAnswer).filter_by(attempt_id=attempt.id,question_id=question_id).first()
    if row:row.answer=payload.answer
    else:db.add(AttemptAnswer(attempt_id=attempt.id,question_id=question_id,answer=payload.answer))
    db.commit();return {"message":"Answer saved"}

@router.post("/attempts/{attempt_id}/submit")
def submit_attempt(attempt_id:UUID,ctx:AuthContext=Depends(require_roles("candidate")),db:Session=Depends(get_db)):
    attempt=db.query(ExamAttempt).filter_by(id=attempt_id,organization_id=ctx.user.organization_id,candidate_user_id=ctx.user.id,status="in_progress").first()
    if not attempt:raise HTTPException(404,"Active attempt not found")
    links=db.query(ExamQuestion).options(joinedload(ExamQuestion.question)).filter_by(exam_id=attempt.exam_id,organization_id=ctx.user.organization_id).all()
    score=0.0
    for link in links:
        ans=db.query(AttemptAnswer).filter_by(attempt_id=attempt.id,question_id=link.question_id).first()
        if not ans:continue
        expected=str(link.question.correct_answer.get("option_id"))
        actual=str(ans.answer.get("option_id"))
        correct=actual==expected
        ans.is_correct=correct
        ans.marks_awarded=float(link.marks_override or link.question.marks) if correct else 0
        score+=float(ans.marks_awarded)
    total=float(attempt.total_marks or 0)
    percentage=(score/total*100) if total else 0
    attempt.scored_marks=score;attempt.percentage=percentage;attempt.status="submitted";attempt.submitted_at=datetime.now(timezone.utc)
    db.query(ProctorSession).filter_by(attempt_id=attempt.id,status="active").update({"status":"completed","ended_at":attempt.submitted_at})
    result=ExamResult(organization_id=ctx.user.organization_id,attempt_id=attempt.id,exam_id=attempt.exam_id,candidate_user_id=ctx.user.id,scored_marks=score,total_marks=total,percentage=percentage,outcome="pass" if percentage>=float(db.query(Exam).filter_by(id=attempt.exam_id).first().pass_percentage) else "fail")
    db.add(result);db.commit()
    return {"message":"Exam submitted. Result is pending administrator publication.","status":"submitted","result_pending_publication":True}


@router.get("/results")
def candidate_results(ctx:AuthContext=Depends(require_roles("candidate")),db:Session=Depends(get_db)):
    rows=(db.query(ExamResult,Exam).join(Exam,Exam.id==ExamResult.exam_id)
          .filter(ExamResult.organization_id==ctx.user.organization_id,ExamResult.candidate_user_id==ctx.user.id,ExamResult.published_at.isnot(None))
          .order_by(ExamResult.created_at.desc()).all())
    return [{"result_id":str(result.id),"exam_id":str(exam.id),"exam_title":exam.title,
             "score":float(result.scored_marks),"total_marks":float(result.total_marks),
             "percentage":float(result.percentage),"outcome":result.outcome,
             "submitted_at":result.created_at} for result,exam in rows]
