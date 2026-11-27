"""Support repeatable scheduled exam assignments and candidate notifications."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0005_multi_exam_assignments"
down_revision = "0004_feedback"
branch_labels = None
depends_on = None

def upgrade():
    op.drop_constraint("uq_exam_candidate", "exam_candidates", type_="unique")
    op.add_column("exam_candidates", sa.Column("available_from", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exam_candidates", sa.Column("available_until", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exam_candidates", sa.Column("attempt_limit", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("exam_candidates", sa.Column("email_notification_sent", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("exam_candidates", sa.Column("in_app_notification_sent", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("exam_candidates", sa.Column("reminder_sent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exam_attempts", sa.Column("assignment_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("exam_candidates.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_exam_attempts_assignment_id", "exam_attempts", ["assignment_id"])
    op.execute("UPDATE exam_attempts ea SET assignment_id = (SELECT ec.id FROM exam_candidates ec WHERE ec.exam_id = ea.exam_id AND ec.candidate_user_id = ea.candidate_user_id AND ec.organization_id = ea.organization_id ORDER BY ec.assigned_at DESC LIMIT 1) WHERE ea.assignment_id IS NULL")
    op.create_table(
        "candidate_notifications",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("assignment_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("exam_candidates.id", ondelete="SET NULL"), nullable=True),
        sa.Column("notification_type", sa.String(40), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("email_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_candidate_notifications_organization_id", "candidate_notifications", ["organization_id"])
    op.create_index("ix_candidate_notifications_candidate_user_id", "candidate_notifications", ["candidate_user_id"])
    op.create_index("ix_candidate_notifications_assignment_id", "candidate_notifications", ["assignment_id"])

def downgrade():
    op.drop_table("candidate_notifications")
    op.drop_index("ix_exam_attempts_assignment_id", table_name="exam_attempts")
    op.drop_column("exam_attempts", "assignment_id")
    op.drop_column("exam_candidates", "reminder_sent_at")
    op.drop_column("exam_candidates", "in_app_notification_sent")
    op.drop_column("exam_candidates", "email_notification_sent")
    op.drop_column("exam_candidates", "attempt_limit")
    op.drop_column("exam_candidates", "available_until")
    op.drop_column("exam_candidates", "available_from")
    op.create_unique_constraint("uq_exam_candidate", "exam_candidates", ["exam_id", "candidate_user_id"])
