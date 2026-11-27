# TekGenie — Backend Phases 1–7

FastAPI + PostgreSQL + SQLAlchemy 2 + Alembic. This package combines the previously prepared Phase 1 and Phase 2 backend with initial API implementations for Phases 3–7.

## Included
- Phase 1: organization-scoped identity, JWT access tokens, rotating refresh tokens, roles, Admin user management, settings and audit logs.
- Phase 2: departments, candidate profiles, invitations, CSV import and exam assignments.
- Phase 3: examination CRUD, publishing and question attachment.
- Phase 4: MCQ question bank.
- Phase 5: candidate exam attempt, answer save and automatic MCQ evaluation.
- Phase 7: results, summary report and CSV export.
- `frontend-reference/src/services/api.ts`: frontend API client methods for all included API areas.

## Windows setup
1. Install Python 3.11+ and PostgreSQL.
2. Create a PostgreSQL database named `tekgenie_proctor`.
3. Extract this folder and open it in VS Code.
4. Create/activate a virtual environment:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
5. Install dependencies:
   ```powershell
   pip install -r requirements.txt
   ```
6. Copy `.env.example` to `.env`, set `DATABASE_URL` and a strong random `SECRET_KEY`.
7. Apply migrations:
   ```powershell
   alembic upgrade head
   ```
   This upgrades sequentially from `0001_phase1_identity_admin` to `0002_candidates` to `0003_phase3_7`.
8. Seed local demo data:
   ```powershell
   python -m app.seed
   ```
9. Start:
   ```powershell
   uvicorn app.main:app --reload
   ```
10. Browse `http://127.0.0.1:8000/docs`.

## Demo accounts (development only)
- `admin@tekgenie.com` / `Admin@123`
- `candidate@tekgenie.com` / `Candidate@123`

Change these before any shared environment. The seed command is for local development, not production provisioning.

## Migration checks
```powershell
alembic current
alembic history
```
Expected head: `0003_phase3_7`.

## Tests
```powershell
pytest -q
```
The included tests are only smoke tests. They do not constitute full integration, security, concurrency, accessibility, or load testing. Test using a disposable PostgreSQL database before production.

## Important scope boundaries
This is a working backend foundation and initial API implementation, not a production-certified enterprise proctoring system. The Phase 6 endpoints record events reported by the client; they do not perform AI face detection, liveness detection, identity verification, screen capture, or live video streaming. Phase 5 currently grades single-answer MCQ questions only. Email delivery, SMS, payment, SSO/MFA, advanced anti-cheat inference, manual grading, and production deployment hardening remain separate integrations.

See `docs/PHASES_1_TO_7_API_REFERENCE.md` for the complete endpoint list and limitations.


## Multi-examination assignments (Phase 8)

This update extends the existing `exam_candidates` table as the assignment ledger. Each assignment has its own UUID, schedule window, attempt limit, notification state and history. Reassigning the same examination creates a new row; prior assignments and attempts are retained. Existing candidate, exam and attempt records are preserved.

### Database migration

After configuring the database URL in your local `.env`, run:

```powershell
alembic upgrade head
```

Migration `0005_multi_exam_assignments` removes the previous one-exam-per-candidate uniqueness constraint, adds assignment schedule and attempt fields, creates `candidate_notifications`, adds `exam_attempts.assignment_id`, and backfills existing attempts to their prior assignment where a matching record exists. Review and back up production data before applying migrations.

### Admin workflow

Open **Candidates**, click the assigned-test count to review assignment history, or open the candidate Actions menu and choose **Assign examinations**. Select one or more published exams, set the availability window and attempt limit, and choose email and in-app notifications. Every selected exam creates an independent assignment.

### Candidate workflow

Candidates see all assignment records in **My Examinations**, including opening time, deadline, duration, attempt usage and notifications. The API enforces the schedule window and attempt limit. The attempt deadline is the earlier of the assignment deadline and `started_at + duration`. The old exam-start URL remains as a backward-compatible route and resolves to the latest active assignment.

### API endpoints

- `POST /api/v1/admin/candidates/{candidate_user_id}/assign-exams` — create one or more assignment records.
- `GET /api/v1/admin/candidates/{candidate_user_id}/assignments` — assignment and attempt history.
- `PATCH /api/v1/admin/assignments/{assignment_id}` — change schedule/attempt limit or cancel an assignment.
- `POST /api/v1/admin/assignments/{assignment_id}/resend-notification` — resend assignment details.
- `GET /api/v1/admin/reports/assignment-summary` — assignment and attempt counts.
- `GET /api/v1/candidate/notifications` and `POST /api/v1/candidate/notifications/{id}/read` — in-app notifications.
- `GET /api/v1/candidate/exams` — candidate assignment list.
- `POST /api/v1/candidate/exams/assignments/{assignment_id}/start` — start/resume a specific assignment.

### Email setup

For local development, `EMAIL_MODE=console` prints messages in the API terminal and does not deliver email. For actual email delivery configure `EMAIL_MODE=gmail`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_SECURITY` in `.env`. The UI/API reports console-mode messages as not delivered. Never commit `.env` credentials.

### Deadline reminders

The script `scripts/send_exam_reminders.py` creates one in-app reminder and attempts email delivery for each active assignment whose deadline is within the next 24 hours. Schedule it hourly using Windows Task Scheduler or cron. It is intentionally a separate scheduled process; reminders do not run automatically until the operator configures that schedule.

### Audit and reporting

Assignment creation, schedule changes, cancellations and notification resends are written to the existing audit log. Assignment history and the assignment summary endpoint report assignment counts and attempts. Results remain associated with the underlying exam attempt and retain the existing administrator publication control.


## Exam-centric question creation

Questions are now authored in the draft Examination Builder rather than maintained in a reusable Question Bank screen. Admins can create MCQs individually or upload a CSV/XLSX file directly to a draft exam. File upload first returns a validation preview; the Admin must explicitly confirm before valid rows are inserted and linked to that exam. The import endpoint enforces a 10 MB upload limit and 2,000 rows per file.

Import endpoint: `POST /api/v1/admin/exams/{exam_id}/questions/import?confirm=false` for preview, then repeat the same upload with `confirm=true` to save valid rows. Manual creation uses `POST /api/v1/admin/exams/{exam_id}/questions/create`.

Required CSV/XLSX headers: `Question, Subject, Topic, Option A, Option B, Option C, Option D, Correct Answer, Difficulty, Marks`. `Explanation` is optional. Difficulty values: `Easy`, `Medium`, `Hard`; correct answer: `A`, `B`, `C`, or `D`.
