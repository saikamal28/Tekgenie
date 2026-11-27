# Multi-Exam Assignment Implementation

## Decisions applied
- Reassigning the same examination creates a new assignment record and a separate attempt history.
- Candidate notifications default to email + in-app; either can be disabled at assignment time.
- Each assignment stores its own opening time, deadline and attempt limit.

## What changed
- Extended `exam_candidates` as the assignment ledger; removed the old uniqueness rule that blocked reassigning the same exam.
- Added `available_from`, `available_until`, `attempt_limit`, notification flags and reminder tracking.
- Added `exam_attempts.assignment_id` and backfilled historical attempts to their matching assignment.
- Added `candidate_notifications` for candidate-facing notices.
- Added admin bulk assignment, history, schedule update/cancel, resend-notification and summary endpoints.
- Added candidate notification list/read endpoints.
- Candidate exam listing now returns each assignment separately. Starting an exam is assignment-specific and enforces availability and attempt limits.
- Attempt save/submit checks use the earlier of the attempt duration expiry and assignment deadline.
- Candidate UI now shows all assigned exams, assignment windows, attempt usage and in-app notices.
- Admin Candidates table shows assigned-test count, assignment history and an Assign examinations action.
- Added `scripts/send_exam_reminders.py` for one reminder in the 24-hour window before an assignment deadline.

## Apply database migration
Run from the project root after setting your own `.env` values:

```powershell
alembic upgrade head
```

Back up the database before applying migrations in production.

## Start services

```powershell
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

In another terminal:

```powershell
cd frontend-reference
npm ci
npm run dev
```

## Email delivery
`EMAIL_MODE=console` writes the notification to the backend terminal and is not actual email delivery. Configure SMTP and set `EMAIL_MODE=gmail` to send actual email. Do not commit `.env` files.

## Deadline reminder schedule
Configure Windows Task Scheduler to run hourly from the project root:

```powershell
python scripts/send_exam_reminders.py
```

The script processes assignments with a non-null deadline in the next 24 hours and records one reminder per assignment. Until Task Scheduler/cron is configured, automatic reminders will not run.

## API summary
- `POST /api/v1/admin/candidates/{candidate_user_id}/assign-exams`
- `GET /api/v1/admin/candidates/{candidate_user_id}/assignments`
- `PATCH /api/v1/admin/assignments/{assignment_id}`
- `POST /api/v1/admin/assignments/{assignment_id}/resend-notification`
- `GET /api/v1/admin/reports/assignment-summary`
- `GET /api/v1/candidate/notifications`
- `POST /api/v1/candidate/notifications/{notification_id}/read`
- `GET /api/v1/candidate/exams`
- `POST /api/v1/candidate/exams/assignments/{assignment_id}/start`

## Verification limits
Python source compilation passed. A full React TypeScript build and live PostgreSQL/API integration test could not be completed in this environment because frontend dependencies were only partially installed and the Python environment lacks project runtime packages (including psycopg and python-jose). Run the commands above in the user's fully provisioned local environment before production deployment.
