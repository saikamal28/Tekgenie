"""Send one reminder per active exam assignment during the 24 hours before its deadline.
Run hourly using Windows Task Scheduler or cron:
    python scripts/send_exam_reminders.py
"""
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import joinedload
from app.database.session import SessionLocal
from app.models.candidates import ExamCandidate, CandidateNotification
from app.models.identity import User
from app.core.config import settings
from app.core.email import send_email


def main():
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(hours=24)
    db = SessionLocal()
    sent = 0
    try:
        rows = (db.query(ExamCandidate).options(joinedload(ExamCandidate.exam))
                .filter(ExamCandidate.status == "assigned", ExamCandidate.available_until.isnot(None),
                        ExamCandidate.available_until > now, ExamCandidate.available_until <= horizon,
                        ExamCandidate.reminder_sent_at.is_(None)).all())
        for assignment in rows:
            user = db.query(User).filter_by(id=assignment.candidate_user_id, organization_id=assignment.organization_id).first()
            if not user:
                continue
            deadline = assignment.available_until
            message = f"Reminder: {assignment.exam.title} is due by {deadline.isoformat()}. Duration: {assignment.exam.duration_minutes} minutes. Sign in to your TekGenie candidate portal to complete it."
            db.add(CandidateNotification(organization_id=assignment.organization_id,
                candidate_user_id=assignment.candidate_user_id, assignment_id=assignment.id,
                notification_type="exam_deadline_reminder", title=f"Upcoming deadline: {assignment.exam.title}", message=message))
            try:
                portal = settings.FRONTEND_BASE_URL.rstrip("/") + "/"
                send_email(to_email=user.email, subject=f"Reminder: {assignment.exam.title} deadline approaching",
                    text_body=f"Hello {user.full_name},\n\n{message}\n\nCandidate portal: {portal}",
                    html_body=f"<p>Hello {user.full_name},</p><p>{message}</p><p><a href=\"{portal}\">Open candidate portal</a></p>")
            except Exception as exc:
                print(f"Email reminder failed for {user.email}: {exc}")
            assignment.reminder_sent_at = now
            sent += 1
        db.commit()
        print(f"Processed {sent} examination deadline reminder(s).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
