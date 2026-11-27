"""Phase 3-7 exam, question bank, attempt, proctoring and result tables."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
revision = "0003_phase3_7"
down_revision = "0002_candidates"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("exams", sa.Column("pass_percentage", sa.Numeric(6,2), nullable=False, server_default="40"))
    op.create_table("questions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id",ondelete="CASCADE"),nullable=False),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("subject",sa.String(120),nullable=False),sa.Column("topic",sa.String(160)),
        sa.Column("question_type",sa.String(30),nullable=False,server_default="mcq"),sa.Column("prompt",sa.Text(),nullable=False),
        sa.Column("options",postgresql.JSONB(),nullable=False,server_default="[]"),sa.Column("correct_answer",postgresql.JSONB(),nullable=False),
        sa.Column("explanation",sa.Text()),sa.Column("difficulty",sa.String(20),nullable=False,server_default="easy"),
        sa.Column("marks",sa.Numeric(8,2),nullable=False,server_default="1"),sa.Column("is_active",sa.Boolean(),nullable=False,server_default=sa.true()),
        sa.Column("created_at",sa.DateTime(timezone=True),nullable=False),sa.Column("updated_at",sa.DateTime(timezone=True),nullable=False))
    op.create_index("ix_questions_organization_id","questions",["organization_id"])
    op.create_index("ix_questions_subject","questions",["subject"])
    op.create_table("exam_questions",
        sa.Column("id",postgresql.UUID(as_uuid=True),primary_key=True),
        sa.Column("organization_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("organizations.id",ondelete="CASCADE"),nullable=False),
        sa.Column("exam_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("exams.id",ondelete="CASCADE"),nullable=False),
        sa.Column("question_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("questions.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("position",sa.Integer(),nullable=False,server_default="1"),sa.Column("marks_override",sa.Numeric(8,2)),
        sa.UniqueConstraint("exam_id","question_id",name="uq_exam_question"))
    op.create_index("ix_exam_questions_organization_id","exam_questions",["organization_id"])
    op.create_index("ix_exam_questions_exam_id","exam_questions",["exam_id"])
    op.create_table("exam_attempts",
        sa.Column("id",postgresql.UUID(as_uuid=True),primary_key=True),
        sa.Column("organization_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("organizations.id",ondelete="CASCADE"),nullable=False),
        sa.Column("exam_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("exams.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("candidate_user_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("users.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("status",sa.String(30),nullable=False,server_default="in_progress"),sa.Column("started_at",sa.DateTime(timezone=True),nullable=False),
        sa.Column("submitted_at",sa.DateTime(timezone=True)),sa.Column("time_limit_seconds",sa.Integer(),nullable=False),
        sa.Column("total_marks",sa.Numeric(10,2),nullable=False,server_default="0"),sa.Column("scored_marks",sa.Numeric(10,2),nullable=False,server_default="0"),
        sa.Column("percentage",sa.Numeric(6,2),nullable=False,server_default="0"))
    for col in ["organization_id","exam_id","candidate_user_id"]: op.create_index(f"ix_exam_attempts_{col}","exam_attempts",[col])
    op.create_table("attempt_answers",
        sa.Column("id",postgresql.UUID(as_uuid=True),primary_key=True),
        sa.Column("attempt_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("exam_attempts.id",ondelete="CASCADE"),nullable=False),
        sa.Column("question_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("questions.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("answer",postgresql.JSONB(),nullable=False,server_default="{}"),sa.Column("is_correct",sa.Boolean()),
        sa.Column("marks_awarded",sa.Numeric(8,2),nullable=False,server_default="0"),sa.Column("saved_at",sa.DateTime(timezone=True),nullable=False),
        sa.UniqueConstraint("attempt_id","question_id",name="uq_attempt_question_answer"))
    op.create_index("ix_attempt_answers_attempt_id","attempt_answers",["attempt_id"])
    op.create_table("proctor_sessions",
        sa.Column("id",postgresql.UUID(as_uuid=True),primary_key=True),
        sa.Column("organization_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("organizations.id",ondelete="CASCADE"),nullable=False),
        sa.Column("attempt_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("exam_attempts.id",ondelete="CASCADE"),nullable=False,unique=True),
        sa.Column("candidate_user_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("users.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("status",sa.String(30),nullable=False,server_default="active"),sa.Column("started_at",sa.DateTime(timezone=True),nullable=False),
        sa.Column("ended_at",sa.DateTime(timezone=True)),sa.Column("metadata_json",postgresql.JSONB(),nullable=False,server_default="{}"))
    op.create_index("ix_proctor_sessions_organization_id","proctor_sessions",["organization_id"])
    op.create_index("ix_proctor_sessions_candidate_user_id","proctor_sessions",["candidate_user_id"])
    op.create_table("proctor_events",
        sa.Column("id",postgresql.UUID(as_uuid=True),primary_key=True),
        sa.Column("organization_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("organizations.id",ondelete="CASCADE"),nullable=False),
        sa.Column("session_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("proctor_sessions.id",ondelete="CASCADE"),nullable=False),
        sa.Column("event_type",sa.String(60),nullable=False),sa.Column("severity",sa.String(20),nullable=False,server_default="low"),
        sa.Column("details",postgresql.JSONB(),nullable=False,server_default="{}"),sa.Column("occurred_at",sa.DateTime(timezone=True),nullable=False))
    op.create_index("ix_proctor_events_organization_id","proctor_events",["organization_id"])
    op.create_index("ix_proctor_events_session_id","proctor_events",["session_id"])
    op.create_table("exam_results",
        sa.Column("id",postgresql.UUID(as_uuid=True),primary_key=True),
        sa.Column("organization_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("organizations.id",ondelete="CASCADE"),nullable=False),
        sa.Column("attempt_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("exam_attempts.id",ondelete="CASCADE"),nullable=False,unique=True),
        sa.Column("exam_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("exams.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("candidate_user_id",postgresql.UUID(as_uuid=True),sa.ForeignKey("users.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("scored_marks",sa.Numeric(10,2),nullable=False),sa.Column("total_marks",sa.Numeric(10,2),nullable=False),
        sa.Column("percentage",sa.Numeric(6,2),nullable=False),sa.Column("outcome",sa.String(20),nullable=False,server_default="pending"),
        sa.Column("published_at",sa.DateTime(timezone=True)),sa.Column("created_at",sa.DateTime(timezone=True),nullable=False))
    for col in ["organization_id","exam_id","candidate_user_id"]: op.create_index(f"ix_exam_results_{col}","exam_results",[col])

def downgrade():
    op.drop_table("exam_results"); op.drop_table("proctor_events"); op.drop_table("proctor_sessions")
    op.drop_table("attempt_answers"); op.drop_table("exam_attempts"); op.drop_table("exam_questions")
    op.drop_index("ix_questions_subject",table_name="questions"); op.drop_index("ix_questions_organization_id",table_name="questions"); op.drop_table("questions")
    op.drop_column("exams", "pass_percentage")
