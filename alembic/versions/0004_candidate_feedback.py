"""Add persisted candidate feedback."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0004_feedback"
down_revision = "0003_phase3_7"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "candidate_feedback",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("exam_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("exams.id", ondelete="SET NULL"), nullable=True),
        sa.Column("topic", sa.String(120), nullable=False),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="open"),
        sa.Column("reviewed_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_candidate_feedback_organization_id", "candidate_feedback", ["organization_id"])
    op.create_index("ix_candidate_feedback_candidate_user_id", "candidate_feedback", ["candidate_user_id"])
    op.create_index("ix_candidate_feedback_exam_id", "candidate_feedback", ["exam_id"])
    op.create_index("ix_candidate_feedback_status", "candidate_feedback", ["status"])
    op.create_index("ix_candidate_feedback_created_at", "candidate_feedback", ["created_at"])


def downgrade():
    op.drop_table("candidate_feedback")
