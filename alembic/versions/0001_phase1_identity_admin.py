"""Create Phase 1 identity, authentication and admin tables.

Revision ID: 0001_phase1
Revises:
"""
from alembic import op
from app.database.base import Base
from app import models  # noqa: F401

revision = "0001_phase1"
down_revision = None
branch_labels = None
depends_on = None

PHASE1_TABLES = [
    "organizations", "roles", "permissions", "users", "user_roles",
    "role_permissions", "refresh_tokens", "audit_logs", "organization_settings",
]

def upgrade():
    # Keep the baseline limited to Phase 1 tables; later migrations own later tables.
    Base.metadata.create_all(bind=op.get_bind(), tables=[Base.metadata.tables[name] for name in PHASE1_TABLES])

def downgrade():
    Base.metadata.drop_all(bind=op.get_bind(), tables=[Base.metadata.tables[name] for name in reversed(PHASE1_TABLES)])
