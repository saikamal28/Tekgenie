
from uuid import UUID
import csv
import io

from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import and_, func, distinct
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.database.session import get_db
from app.dependencies import AuthContext, require_roles, record_audit
from app.models.candidates import Exam, ExamCandidate
from app.models.product import ExamQuestion, Question
from app.schemas.product import (
    ExamCreateIn,
    ExamUpdateIn,
    ExamOut,
    AttachQuestionIn,
    QuestionCreateIn,
)


router = APIRouter(
    prefix="/admin/exams",
    tags=["Phase 3 - Examination Management"],
)


# =====================================================
# HELPER: EXAM RESPONSE WITH CANDIDATE COUNT
# =====================================================

def exam_response(exam: Exam, candidate_count: int):
    return {
        "id": exam.id,
        "title": exam.title,
        "code": exam.code,
        "status": exam.status,
        "duration_minutes": exam.duration_minutes,
        "scheduled_at": exam.scheduled_at,
        "candidate_count": candidate_count,
    }


def get_candidate_count(
    db: Session,
    exam_id: UUID,
    organization_id: UUID,
) -> int:
    return (
        db.query(
            func.count(
                distinct(ExamCandidate.candidate_user_id)
            )
        )
        .filter(
            ExamCandidate.exam_id == exam_id,
            ExamCandidate.organization_id == organization_id,
            ExamCandidate.status == "assigned",
        )
        .scalar()
        or 0
    )


# =====================================================
# LIST EXAMS WITH ASSIGNED CANDIDATE COUNT
# =====================================================

@router.get("", response_model=list[ExamOut])
def list_exams(
    ctx: AuthContext = Depends(
        require_roles("admin")
    ),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(
            Exam,
            func.count(
                distinct(ExamCandidate.candidate_user_id)
            ).label("candidate_count"),
        )
        .outerjoin(
            ExamCandidate,
            and_(
                ExamCandidate.exam_id == Exam.id,
                ExamCandidate.organization_id == Exam.organization_id,
                ExamCandidate.status == "assigned",
            ),
        )
        .filter(
            Exam.organization_id == ctx.user.organization_id
        )
        .group_by(Exam.id)
        .order_by(Exam.created_at.desc())
        .all()
    )

    return [
        exam_response(exam, candidate_count)
        for exam, candidate_count in rows
    ]


# =====================================================
# CREATE EXAM
# =====================================================

@router.post("", response_model=ExamOut, status_code=201)
def create_exam(
    payload: ExamCreateIn,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()

    existing_exam = db.query(Exam).filter_by(
        organization_id=ctx.user.organization_id,
        code=code,
    ).first()

    if existing_exam:
        raise HTTPException(
            status_code=409,
            detail="Exam code already exists",
        )

    row = Exam(
        organization_id=ctx.user.organization_id,
        title=payload.title.strip(),
        code=code,
        status="draft",
        duration_minutes=payload.duration_minutes,
        pass_percentage=payload.pass_percentage,
        scheduled_at=payload.scheduled_at,
    )

    db.add(row)
    db.flush()

    record_audit(
        db,
        organization_id=ctx.user.organization_id,
        actor_user_id=ctx.user.id,
        action="exam.create",
        resource_type="exam",
        resource_id=row.id,
        details={"code": code},
    )

    db.commit()
    db.refresh(row)

    return exam_response(row, 0)


# =====================================================
# UPDATE EXAM
# =====================================================

@router.patch("/{exam_id}", response_model=ExamOut)
def update_exam(
    exam_id: UUID,
    payload: ExamUpdateIn,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = db.query(Exam).filter_by(
        id=exam_id,
        organization_id=ctx.user.organization_id,
    ).first()

    if not row:
        raise HTTPException(
            status_code=404,
            detail="Exam not found",
        )

    changes = payload.model_dump(exclude_unset=True)

    for key, value in changes.items():
        setattr(row, key, value)

    db.commit()
    db.refresh(row)

    candidate_count = get_candidate_count(
        db,
        row.id,
        ctx.user.organization_id,
    )

    return exam_response(row, candidate_count)


# =====================================================
# EXAMINATION VALIDATION
# =====================================================

@router.post("/{exam_id}/validate")
def validate_exam(
    exam_id: UUID,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = db.query(Exam).filter_by(id=exam_id, organization_id=ctx.user.organization_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Exam not found")
    attached = (
        db.query(ExamQuestion, Question)
        .join(Question, Question.id == ExamQuestion.question_id)
        .filter(ExamQuestion.exam_id == exam_id,
                ExamQuestion.organization_id == ctx.user.organization_id)
        .order_by(ExamQuestion.position.asc())
        .all()
    )
    errors: list[str] = []
    warnings: list[str] = []
    if not row.title or len(row.title.strip()) < 3:
        errors.append("Examination title must contain at least 3 characters")
    if row.duration_minutes < 1 or row.duration_minutes > 600:
        errors.append("Duration must be between 1 and 600 minutes")
    if not attached:
        errors.append("Add at least one question before publishing")
    total_marks = 0.0
    seen: set[UUID] = set()
    for index, (link, question) in enumerate(attached, start=1):
        if question.organization_id != ctx.user.organization_id:
            errors.append(f"Question at position {index} belongs to another organization")
        if not question.is_active:
            errors.append(f"Question at position {index} is archived")
        if question.id in seen:
            errors.append(f"Duplicate question at position {index}")
        seen.add(question.id)
        option_ids = {str(option.get("id", "")) for option in (question.options or [])}
        correct_id = str((question.correct_answer or {}).get("option_id", ""))
        if question.question_type != "mcq" or not correct_id or correct_id not in option_ids:
            errors.append(f"Question at position {index} has an invalid answer configuration")
        marks = float(link.marks_override if link.marks_override is not None else question.marks)
        if marks <= 0:
            errors.append(f"Question at position {index} must have positive marks")
        total_marks += marks
    if len(attached) < 5:
        warnings.append("This examination contains fewer than 5 questions")
    return {
        "valid": len(errors) == 0,
        "question_count": len(attached),
        "total_marks": round(total_marks, 2),
        "errors": errors,
        "warnings": warnings,
    }






@router.post("/{exam_id}/questions/create", status_code=201)
def create_exam_question(
    exam_id: UUID, payload: QuestionCreateIn,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Create a question in the context of a draft exam and attach it atomically."""
    exam = db.query(Exam).filter_by(id=exam_id, organization_id=ctx.user.organization_id).first()
    if not exam:
        raise HTTPException(status_code=404, detail="Examination not found")
    if exam.status != "draft":
        raise HTTPException(status_code=409, detail="Questions can only be added to a draft examination")
    option_ids = [str(item.get("id", "")).strip() for item in payload.options]
    if len(option_ids) < 2 or len(set(option_ids)) != len(option_ids) or any(not item for item in option_ids):
        raise HTTPException(status_code=422, detail="Question options must have unique, non-empty ids")
    if any(not str(item.get("text", "")).strip() for item in payload.options):
        raise HTTPException(status_code=422, detail="All answer options must contain text")
    correct_id = str(payload.correct_answer.get("option_id", ""))
    if correct_id not in option_ids:
        raise HTTPException(status_code=422, detail="Correct answer must match one of the options")
    question = Question(organization_id=ctx.user.organization_id, created_by_user_id=ctx.user.id, **payload.model_dump())
    db.add(question)
    db.flush()
    position = (db.query(func.max(ExamQuestion.position)).filter(ExamQuestion.exam_id == exam.id, ExamQuestion.organization_id == ctx.user.organization_id).scalar() or 0) + 1
    db.add(ExamQuestion(organization_id=ctx.user.organization_id, exam_id=exam.id, question_id=question.id, position=position))
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="exam.question.create", resource_type="exam", resource_id=exam.id, details={"question_id": str(question.id), "position": position})
    db.commit()
    return {"message": "Question created and added to examination", "question_id": str(question.id), "position": position}


@router.post("/{exam_id}/questions/import")
async def import_exam_questions(
    exam_id: UUID,
    file: UploadFile = File(...),
    confirm: bool = Query(False),
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Preview by default; persist valid rows only after explicit confirmation."""
    exam = db.query(Exam).filter_by(id=exam_id, organization_id=ctx.user.organization_id).first()
    if not exam:
        raise HTTPException(status_code=404, detail="Examination not found")
    if exam.status != "draft":
        raise HTTPException(status_code=409, detail="Questions can only be imported into a draft examination")
    filename = (file.filename or "").lower()
    raw = await file.read()
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Maximum upload size is 10 MB")
    required = ["question", "subject", "topic", "option a", "option b", "option c", "option d", "correct answer", "difficulty", "marks"]
    try:
        if filename.endswith(".csv"):
            rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
        elif filename.endswith(".xlsx"):
            from openpyxl import load_workbook
            workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
            values = list(workbook.active.iter_rows(values_only=True))
            if not values:
                raise ValueError("The spreadsheet is empty")
            headers = [str(value or "").strip().lower() for value in values[0]]
            rows = [dict(zip(headers, row)) for row in values[1:]]
        else:
            raise HTTPException(status_code=415, detail="Upload an .xlsx or .csv file")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Unable to read import file: {exc}")
    if not rows:
        raise HTTPException(status_code=422, detail="The import file contains no question rows")
    headers = {str(key).strip().lower() for key in rows[0].keys()}
    missing = [column for column in required if column not in headers]
    if missing:
        raise HTTPException(status_code=422, detail={"message": "Import template columns are missing", "missing_columns": missing})
    if len(rows) > 2000:
        raise HTTPException(status_code=413, detail="Maximum 2,000 questions per import")
    valid_rows, errors, seen = [], [], set()
    for row_number, row in enumerate(rows, start=2):
        normalized = {str(k).strip().lower(): ("" if v is None else str(v).strip()) for k, v in row.items()}
        prompt = normalized.get("question", "")
        options_text = [normalized.get(f"option {letter}", "") for letter in "abcd"]
        answer = normalized.get("correct answer", "").upper()
        difficulty = normalized.get("difficulty", "easy").lower()
        try:
            marks = float(normalized.get("marks", "1"))
        except (TypeError, ValueError):
            marks = 0
        problems = []
        if len(prompt) < 5: problems.append("Question must contain at least 5 characters")
        if any(not value for value in options_text): problems.append("All four options are required")
        if answer not in {"A", "B", "C", "D"}: problems.append("Correct Answer must be A, B, C or D")
        if difficulty not in {"easy", "medium", "hard"}: problems.append("Difficulty must be Easy, Medium or Hard")
        if marks <= 0 or marks > 100: problems.append("Marks must be greater than 0 and no more than 100")
        key = prompt.casefold()
        if key in seen: problems.append("Duplicate question in this file")
        seen.add(key)
        if problems:
            errors.append({"row": row_number, "question": prompt[:100], "errors": problems})
        else:
            valid_rows.append({"subject": normalized.get("subject") or "General", "topic": normalized.get("topic") or None, "prompt": prompt, "options": options_text, "answer": answer, "difficulty": difficulty, "marks": marks, "explanation": normalized.get("explanation") or None})
    if not confirm:
        return {"preview": True, "total_rows": len(rows), "valid": len(valid_rows), "invalid": len(errors), "errors": errors, "sample": [{"question": row["prompt"], "subject": row["subject"], "difficulty": row["difficulty"], "marks": row["marks"]} for row in valid_rows[:10]], "message": "Review the preview and confirm to add valid questions to this examination."}
    if not valid_rows:
        raise HTTPException(status_code=422, detail={"message": "No valid questions to import", "errors": errors})
    created = []
    next_position = (db.query(func.max(ExamQuestion.position)).filter(ExamQuestion.exam_id == exam.id, ExamQuestion.organization_id == ctx.user.organization_id).scalar() or 0) + 1
    for offset, item in enumerate(valid_rows):
        question = Question(organization_id=ctx.user.organization_id, created_by_user_id=ctx.user.id, subject=item["subject"], topic=item["topic"], prompt=item["prompt"], question_type="mcq", options=[{"id": letter, "text": text} for letter, text in zip("ABCD", item["options"])], correct_answer={"option_id": item["answer"]}, explanation=item["explanation"], difficulty=item["difficulty"], marks=item["marks"], is_active=True)
        db.add(question)
        db.flush()
        db.add(ExamQuestion(organization_id=ctx.user.organization_id, exam_id=exam.id, question_id=question.id, position=next_position + offset))
        created.append(str(question.id))
    record_audit(db, organization_id=ctx.user.organization_id, actor_user_id=ctx.user.id, action="exam.questions.import", resource_type="exam", resource_id=exam.id, details={"created": len(created), "invalid": len(errors), "filename": file.filename})
    db.commit()
    return {"preview": False, "created": len(created), "invalid": len(errors), "errors": errors, "question_ids": created}


# =====================================================
# PUBLISH EXAM
# =====================================================

@router.post("/{exam_id}/publish", response_model=ExamOut)
def publish_exam(
    exam_id: UUID,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = db.query(Exam).filter_by(
        id=exam_id,
        organization_id=ctx.user.organization_id,
    ).first()

    if not row:
        raise HTTPException(
            status_code=404,
            detail="Exam not found",
        )

    attached = (
        db.query(ExamQuestion, Question)
        .join(Question, Question.id == ExamQuestion.question_id)
        .filter(ExamQuestion.exam_id == exam_id,
                ExamQuestion.organization_id == ctx.user.organization_id)
        .all()
    )
    validation_errors = []
    if not attached:
        validation_errors.append("Add at least one question before publishing")
    for index, (link, question) in enumerate(attached, start=1):
        option_ids = {str(option.get("id", "")) for option in (question.options or [])}
        correct_id = str((question.correct_answer or {}).get("option_id", ""))
        if not question.is_active or question.question_type != "mcq" or not correct_id or correct_id not in option_ids:
            validation_errors.append(f"Question at position {index} is inactive or has invalid answer configuration")
        marks = float(link.marks_override if link.marks_override is not None else question.marks)
        if marks <= 0:
            validation_errors.append(f"Question at position {index} has invalid marks")
    if validation_errors:
        raise HTTPException(status_code=422, detail={"message": "Examination failed validation", "errors": validation_errors})

    row.status = "published"

    db.commit()
    db.refresh(row)

    candidate_count = get_candidate_count(
        db,
        row.id,
        ctx.user.organization_id,
    )

    return exam_response(row, candidate_count)


# =====================================================
# ATTACH QUESTION TO EXAM
# =====================================================

@router.post("/{exam_id}/questions", status_code=201)
def attach_question(
    exam_id: UUID,
    payload: AttachQuestionIn,
    ctx: AuthContext = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    # Step 1: Verify examination
    exam = db.query(Exam).filter_by(
        id=exam_id,
        organization_id=ctx.user.organization_id,
    ).first()

    if not exam:
        raise HTTPException(
            status_code=404,
            detail="Exam not found",
        )

    # Step 2: Verify question
    question = db.query(Question).filter_by(
        id=payload.question_id,
        organization_id=ctx.user.organization_id,
        is_active=True,
    ).first()

    if not question:
        raise HTTPException(
            status_code=404,
            detail="Question not found",
        )

    # Step 3: Check whether already attached
    existing = db.query(ExamQuestion).filter_by(
        exam_id=exam_id,
        question_id=payload.question_id,
        organization_id=ctx.user.organization_id,
    ).first()

    if existing:
        raise HTTPException(
            status_code=409,
            detail="Question is already attached to this examination",
        )

    # Step 4: Create examination-question relationship
    try:
        next_position = (db.query(func.max(ExamQuestion.position)).filter(
            ExamQuestion.exam_id == exam_id,
            ExamQuestion.organization_id == ctx.user.organization_id,
        ).scalar() or 0) + 1
        row = ExamQuestion(
            organization_id=ctx.user.organization_id,
            exam_id=exam_id,
            question_id=question.id,
            position=max(payload.position, next_position),
            marks_override=payload.marks_override,
        )

        db.add(row)
        db.commit()
        db.refresh(row)

        return {
            "message": "Question attached successfully",
            "id": str(row.id),
            "exam_id": str(exam_id),
            "question_id": str(question.id),
        }

    except IntegrityError as exc:
        db.rollback()

        print(
            "ExamQuestion integrity error:",
            str(exc.orig),
        )

        raise HTTPException(
            status_code=409,
            detail=(
                "Question may already be attached "
                "or a database constraint was violated"
            ),
        )

    except SQLAlchemyError as exc:
        db.rollback()

        print(
            "ExamQuestion database error:",
            str(exc),
        )

        raise HTTPException(
            status_code=500,
            detail="Database error while attaching question",
        )
