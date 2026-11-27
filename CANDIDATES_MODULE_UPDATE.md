# TekGenie Proctor — Candidates module update

This update follows the supplied Candidates UI reference while retaining the existing React/FastAPI/PostgreSQL architecture.

## Frontend changes

- `frontend-reference/src/App.tsx`
  - Candidate table now shows Candidate, User ID (candidate code), Department, Assigned Exam, Status and a three-dot action menu.
  - Toolbar includes search, status filter, CSV import, CSV export and Add candidate.
  - Edit candidate modal updates full name, email, mobile, department and current exam assignment.
  - Reset password modal validates matching passwords and the 12-character minimum.
  - Enable/disable and permanent-delete actions call backend APIs and refresh the list.
  - Candidate records are mapped from API responses; no new sample candidate rows are added.
- `frontend-reference/src/services/api.ts`
  - Added typed edit fields, password reset and permanent-delete requests.
- `frontend-reference/src/styles.css`
  - Added styling for the candidate three-dot action menu.

## Backend changes

- `app/schemas/candidates.py`
  - Candidate update now accepts email and exam_id.
  - Added password reset request schema.
- `app/api/v1/candidates.py`
  - Candidate edit updates email with organization-level duplicate validation.
  - Exam assignment changes preserve old assignment rows by marking them `reassigned` or `unassigned` and activating/creating the selected assignment.
  - Added password reset endpoint.
  - Added guarded permanent deletion endpoint. A candidate with exam attempts or results cannot be permanently deleted; disable the account instead to preserve examination history.

## API routes added

- `POST /api/v1/admin/candidates/{user_id}/reset-password`
- `DELETE /api/v1/admin/candidates/{user_id}/permanent`

Existing candidate list/create/update/deactivate/invite/import routes remain in place.

## Database migration

No migration is required. The changes use existing columns and tables (`users`, `candidate_profiles`, `departments`, `exams`, `exam_candidates`, `exam_attempts`, `exam_results`, and audit logging).

## Run locally

Backend (from the backend/project root where `app/` and `.env` are located):

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Frontend:

```powershell
cd frontend-reference
npm install
npm run dev
```

Open `http://localhost:5173` and sign in as an Admin.

## Important

The ZIP intentionally excludes `.env`, `.env.local`, `.venv`, `node_modules`, `.git`, caches and build output. Keep your existing local environment files and do not overwrite them with this archive.
