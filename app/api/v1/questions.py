from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.database.session import get_db
from app.dependencies import AuthContext, require_roles, record_audit
from app.models.product import Question
from app.schemas.product import QuestionCreateIn, QuestionUpdateIn, QuestionOut

router = APIRouter(prefix="/admin/questions", tags=["Phase 4 - Question Bank"])


def validate_question_content(question_type: str, options: list[dict], correct_answer: dict) -> None:
    if question_type != "mcq":
        raise HTTPException(status_code=422, detail="This release supports single-answer MCQ questions only")
    option_ids = [str(option.get("id", "")).strip() for option in options]
    if len(option_ids) < 2 or any(not option_id for option_id in option_ids):
        raise HTTPException(status_code=422, detail="Every option must have a non-empty id")
    if len(set(option_ids)) != len(option_ids):
        raise HTTPException(status_code=422, detail="Option ids must be unique")
    correct_id = str(correct_answer.get("option_id", ""))
    if not correct_id or correct_id not in set(option_ids):
        raise HTTPException(status_code=422, detail="correct_answer.option_id must match one of the option ids")
    if any(not str(option.get("text", "")).strip() for option in options):
        raise HTTPException(status_code=422, detail="All answer options must contain text")


@router.post("", response_model=QuestionOut, status_code=201)
def create_question(payload: QuestionCreateIn, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    validate_question_content(payload.question_type, payload.options, payload.correct_answer)
    duplicate = db.query(Question).filter(
        Question.organization_id == ctx.user.organization_id,
        func.lower(func.trim(Question.prompt)) == payload.prompt.strip().lower(),
        func.lower(Question.subject) == payload.subject.strip().lower(),
        Question.is_active.is_(True),
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail=f"A similar active question already exists (ID: {duplicate.id})")
    values = payload.model_dump()
    values["subject"] = payload.subject.strip()
    values["prompt"] = payload.prompt.strip()
    values["difficulty"] = payload.difficulty.lower()
    row = Question(organization_id=ctx.user.organization_id, created_by_user_id=ctx.user.id, **values)
    db.add(row)
    db.flush()
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id,
                 action="question.create", resource_type="question", resource_id=row.id,
                 details={"subject": row.subject, "difficulty": row.difficulty})
    db.commit()
    db.refresh(row)
    return row


@router.get("", response_model=list[QuestionOut])
def list_questions(
    subject: str | None = None,
    topic: str | None = None,
    difficulty: str | None = None,
    search: str | None = None,
    include_archived: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=250),
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    q = db.query(Question).filter(Question.organization_id == ctx.user.organization_id)
    if not include_archived:
        q = q.filter(Question.is_active.is_(True))
    if subject:
        q = q.filter(Question.subject.ilike(f"%{subject.strip()}%"))
    if topic:
        q = q.filter(Question.topic.ilike(f"%{topic.strip()}%"))
    if difficulty:
        q = q.filter(Question.difficulty == difficulty.lower())
    if search:
        term = f"%{search.strip()}%"
        q = q.filter((Question.prompt.ilike(term)) | (Question.subject.ilike(term)) | (Question.topic.ilike(term)))
    return q.order_by(Question.created_at.desc()).offset(offset).limit(limit).all()


@router.get("/{question_id}", response_model=QuestionOut)
def get_question(question_id: UUID, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    row = db.query(Question).filter_by(id=question_id, organization_id=ctx.user.organization_id).first()
    if not row:
        raise HTTPException(404, "Question not found")
    return row


@router.patch("/{question_id}", response_model=QuestionOut)
def update_question(question_id: UUID, payload: QuestionUpdateIn, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    row = db.query(Question).filter_by(id=question_id, organization_id=ctx.user.organization_id).first()
    if not row:
        raise HTTPException(404, "Question not found")
    changes = payload.model_dump(exclude_unset=True)
    options = changes.get("options", row.options)
    correct_answer = changes.get("correct_answer", row.correct_answer)
    question_type = changes.get("question_type", row.question_type)
    validate_question_content(question_type, options, correct_answer)
    if "prompt" in changes:
        changes["prompt"] = changes["prompt"].strip()
    if "subject" in changes:
        changes["subject"] = changes["subject"].strip()
    if "difficulty" in changes:
        changes["difficulty"] = changes["difficulty"].lower()
    for key, value in changes.items():
        setattr(row, key, value)
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id,
                 action="question.update", resource_type="question", resource_id=row.id,
                 details={"updated_fields": sorted(changes.keys())})
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{question_id}")
def deactivate_question(question_id: UUID, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    row = db.query(Question).filter_by(id=question_id, organization_id=ctx.user.organization_id).first()
    if not row:
        raise HTTPException(404, "Question not found")
    row.is_active = False
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id,
                 action="question.archive", resource_type="question", resource_id=row.id)
    db.commit()
    return {"message": "Question archived"}


@router.post("/{question_id}/restore", response_model=QuestionOut)
def restore_question(question_id: UUID, ctx: AuthContext = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    row = db.query(Question).filter_by(id=question_id, organization_id=ctx.user.organization_id).first()
    if not row:
        raise HTTPException(404, "Question not found")
    row.is_active = True
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id,
                 action="question.restore", resource_type="question", resource_id=row.id)
    db.commit()
    db.refresh(row)
    return row
