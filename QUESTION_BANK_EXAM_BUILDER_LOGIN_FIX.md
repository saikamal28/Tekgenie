# TekGenie Proctor – Question Bank, Exam Validation and Login Fix

## Changes in this update

### Login
- Removed the 6–8 character password regex from the sign-in handler.
- Removed the visible `6–8 characters...` helper text from the login screen.
- Removed the HTML min/max length restrictions from the login password input so existing credentials are submitted unchanged.
- Changed the FastAPI `LoginRequest` schema to accept an existing password string (1–256 characters) without applying new-password complexity rules.
- New-password policy remains separate: 8–12 characters with uppercase, lowercase, number and special character, for invitation acceptance and password change.

### Question Bank
- Added `PATCH /api/v1/admin/questions/{question_id}` for updating a question.
- Added `POST /api/v1/admin/questions/{question_id}/restore` for restoring an archived question.
- Extended listing filters with topic, offset and include_archived.
- Added server-side validation for supported MCQ question records, option IDs, correct answer references, and non-empty option text.
- Added organization-scoped duplicate detection by normalized subject and prompt.
- Added audit events for create, update, archive and restore.
- Exposed correct_answer and explanation in the admin QuestionOut response so the admin editor can round-trip a question.
- Connected the Question Bank page load to `GET /admin/questions` and grouped returned database questions by subject.
- Connected create/edit/archive UI actions to the backend APIs instead of treating localStorage as the source of truth for question records.
- Removed persistence of `tg_question_sets` to localStorage. The UI grouping is a presentation grouping by subject, not a separate database question-set entity.

### Examination publishing
- Added `POST /api/v1/admin/exams/{exam_id}/validate`.
- Validation checks question presence, active state, answer configuration, positive marks and duration.
- Publishing now performs the same core server-side checks and rejects invalid examinations with HTTP 422.
- Frontend publish action calls validation first and displays validation errors before attempting publication.

## Important limitations / next development stage
- This update does not yet implement immutable published-exam question snapshots. Editing a question after publication may still affect a future attempt if the engine reads the live Question row. Do not use post-publication question edits for live/high-stakes exams until snapshots are implemented.
- Bulk Excel/CSV import and export are not included in this update.
- Subject/topic management tables and examination sections are not included yet; subject groups in the current UI are derived from question.subject.
- Only single-answer MCQ is supported by the current assessment engine.
- Full React build and live PostgreSQL integration were not verified in this environment because frontend dependency installation timed out and no live database was available.

## Apply and run
1. Extract the ZIP into a new project folder.
2. Configure the backend `.env` using the project's existing environment example/documentation.
3. Install backend dependencies: `pip install -r requirements.txt`.
4. Apply existing migrations: `alembic upgrade head` (this update adds no new database columns or migration).
5. Start backend: `uvicorn app.main:app --reload --port 8001`.
6. In another terminal: `cd frontend-reference; npm ci; npm run dev`.

## Login troubleshooting
If login still returns `Invalid email or password`, that message is now an authentication result, not the old 6–8 character frontend/backend policy. Verify the exact email, password hash, account active status, organization slug (`tekgenie-demo` is currently sent by the frontend), and backend database connection. Do not reset or overwrite the password hash directly without using the password hashing function.
