"""Add candidate profiles, departments, exam assignment foundation and invitations.

Revision ID: 0002_candidates
Revises: 0001_phase1
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002_candidates"
down_revision = "0001_phase1"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "departments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "name", name="uq_departments_org_name"),
    )
    op.create_index("ix_departments_organization_id", "departments", ["organization_id"])

    op.create_table(
        "candidate_profiles",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, nullable=False),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("candidate_code", sa.String(60), nullable=False),
        sa.Column("mobile", sa.String(30), nullable=True),
        sa.Column("department_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
        sa.Column("profile_status", sa.String(30), nullable=False, server_default="invited"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "candidate_code", name="uq_candidate_org_code"),
    )
    op.create_index("ix_candidate_profiles_organization_id", "candidate_profiles", ["organization_id"])
    op.create_index("ix_candidate_profiles_department_id", "candidate_profiles", ["department_id"])

    op.create_table(
        "exams",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("code", sa.String(60), nullable=False),
        sa.Column("status", sa.String(30), nullable=False, server_default="draft"),
        sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_exams_org_code"),
    )
    op.create_index("ix_exams_organization_id", "exams", ["organization_id"])

    op.create_table(
        "exam_candidates",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("exam_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("exams.id", ondelete="CASCADE"), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("assigned_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(30), nullable=False, server_default="assigned"),
        sa.UniqueConstraint("exam_id", "candidate_user_id", name="uq_exam_candidate"),
    )
    op.create_index("ix_exam_candidates_organization_id", "exam_candidates", ["organization_id"])
    op.create_index("ix_exam_candidates_exam_id", "exam_candidates", ["exam_id"])
    op.create_index("ix_exam_candidates_candidate_user_id", "exam_candidates", ["candidate_user_id"])

    op.create_table(
        "candidate_invitations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_candidate_invitations_organization_id", "candidate_invitations", ["organization_id"])
    op.create_index("ix_candidate_invitations_candidate_user_id", "candidate_invitations", ["candidate_user_id"])
    op.create_index("ix_candidate_invitations_token_hash", "candidate_invitations", ["token_hash"])


def downgrade():
    op.drop_index("ix_candidate_invitations_token_hash", table_name="candidate_invitations")
    op.drop_index("ix_candidate_invitations_candidate_user_id", table_name="candidate_invitations")
    op.drop_index("ix_candidate_invitations_organization_id", table_name="candidate_invitations")
    op.drop_table("candidate_invitations")
    op.drop_index("ix_exam_candidates_candidate_user_id", table_name="exam_candidates")
    op.drop_index("ix_exam_candidates_exam_id", table_name="exam_candidates")
    op.drop_index("ix_exam_candidates_organization_id", table_name="exam_candidates")
    op.drop_table("exam_candidates")
    op.drop_index("ix_exams_organization_id", table_name="exams")
    op.drop_table("exams")
    op.drop_index("ix_candidate_profiles_department_id", table_name="candidate_profiles")
    op.drop_index("ix_candidate_profiles_organization_id", table_name="candidate_profiles")
    op.drop_table("candidate_profiles")
    op.drop_index("ix_departments_organization_id", table_name="departments")
    op.drop_table("departments")
