from sqlalchemy.orm import Session, selectinload
from app.database.session import SessionLocal
from app.models import Organization, Role, Permission, User, UserRole, RolePermission
from app.models.candidates import Exam, CandidateProfile
from app.core.security import hash_password

ROLES = {
    "admin": "Organization administrator",
    "candidate": "Candidate who takes assigned examinations",
}
PERMISSIONS = [
    ("admin.dashboard.read", "View admin dashboard"),
    ("admin.users.read", "View organization users"),
    ("admin.users.write", "Create and update organization users"),
    ("admin.settings.write", "Manage organization settings"),
    ("admin.audit.read", "View audit logs"),
]

DEMO_USERS = [
    ("admin@tekgenie.com", "TekGenie Admin", "Admin@123", "admin"),
    ("candidate@tekgenie.com", "Demo Candidate", "Candidate@123", "candidate"),
]

def seed(db: Session):
    org = db.query(Organization).filter_by(slug="tekgenie-demo").first()
    if not org:
        org = Organization(name="TekGenie", slug="tekgenie-demo", is_active=True)
        db.add(org)
        db.flush()

    role_rows = {}
    for name, description in ROLES.items():
        row = db.query(Role).filter_by(name=name).first()
        if not row:
            row = Role(name=name, description=description)
            db.add(row)
            db.flush()
        role_rows[name] = row

    permission_rows = {}
    for code, description in PERMISSIONS:
        row = db.query(Permission).filter_by(code=code).first()
        if not row:
            row = Permission(code=code, description=description)
            db.add(row)
            db.flush()
        permission_rows[code] = row

    for code, permission in permission_rows.items():
        rp = db.query(RolePermission).filter_by(role_id=role_rows["admin"].id, permission_id=permission.id).first()
        if not rp:
            db.add(RolePermission(role_id=role_rows["admin"].id, permission_id=permission.id))

    for email, full_name, password, role_name in DEMO_USERS:
        user = db.query(User).filter_by(organization_id=org.id, email=email).first()
        if not user:
            user = User(
                organization_id=org.id, email=email, full_name=full_name,
                password_hash=hash_password(password), is_active=True, is_verified=True
            )
            db.add(user)
            db.flush()
        assignment = db.query(UserRole).filter_by(user_id=user.id, role_id=role_rows[role_name].id).first()
        if not assignment:
            db.add(UserRole(user_id=user.id, role_id=role_rows[role_name].id))
        if role_name == "candidate":
            candidate_profile = db.query(CandidateProfile).filter_by(user_id=user.id, organization_id=org.id).first()
            if not candidate_profile:
                db.add(CandidateProfile(user_id=user.id, organization_id=org.id, candidate_code="DEMO-CAND-001", profile_status="active"))

    demo_exam = db.query(Exam).filter_by(organization_id=org.id, code="GEA-2026-014").first()
    if not demo_exam:
        db.add(Exam(organization_id=org.id, title="Graduate Engineering Assessment", code="GEA-2026-014", status="published", duration_minutes=90))

    db.commit()

if __name__ == "__main__":
    with SessionLocal() as session:
        seed(session)
    print("Seed completed. Change demo passwords before production.")
