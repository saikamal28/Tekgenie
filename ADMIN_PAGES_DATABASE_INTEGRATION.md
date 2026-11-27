# Admin pages: PostgreSQL integration

This update connects the Admin Feedback, Live Monitoring, Audit Logs and Reports pages to the existing FastAPI/PostgreSQL data.

## What changed

- Feedback: added `candidate_feedback` model/table, admin list and review-status endpoints, and candidate feedback submission endpoint.
- Live Monitoring: session list now includes candidate, examination, attempt status and persisted proctor-event counts. The page refreshes the session list every 10 seconds and can expand a session to load its persisted events.
- Audit Logs: existing audit endpoint now returns the actor's name/email with the audit event; the page renders actual audit records and exports the displayed database rows.
- Reports: existing report summary endpoint now calculates candidate/exam/attempt counts, result averages, pass/fail counts, proctor session integrity and per-exam result averages. The page exports actual result rows.

## Database migration

A new Alembic migration creates `candidate_feedback`:

```powershell
alembic upgrade head
```

Run this from the backend project root, where `alembic.ini` and `.env` are located. This migration is required because the original project did not contain a feedback table/model.

## Start the backend

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

## Start the frontend

```powershell
cd frontend-reference
npm install
npm run dev
```

## API endpoints added/used

- `GET /api/v1/admin/feedback`
- `PATCH /api/v1/admin/feedback/{feedback_id}`
- `POST /api/v1/candidate/feedback`
- `GET /api/v1/admin/proctor/sessions`
- `GET /api/v1/admin/proctor/sessions/{session_id}/events`
- `GET /api/v1/admin/audit-logs`
- `GET /api/v1/admin/reports/summary`
- `GET /api/v1/admin/results`

All Admin queries are scoped to the authenticated user's organization. No sample feedback, session, audit or report rows are seeded by this update. Empty database tables are shown as empty states.

## Important limitation

Live Monitoring now reads real session metadata and proctoring events from PostgreSQL. It does not display a live webcam stream: video transport requires a separately configured WebRTC/media service, which is not part of the existing Phase 1-7 backend.

## Verification

- Python source and Alembic migration syntax checked with `python -m compileall`.
- Frontend TypeScript check was attempted, but the dependency installation timed out in this environment. Run `npm install` locally and `npm run build` to complete the frontend build check.
