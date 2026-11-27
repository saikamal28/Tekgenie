# TekGenie Proctor — Phase 2 Candidate Management

## Important migration note

The existing Phase 1 database is expected to be at Alembic revision `0001_phase1`. This phase adds revision `0002_candidates`. The Phase 1 baseline migration is scoped to its original nine tables so a fresh installation does not pre-create Phase 2 tables before revision 0002.

## 1. Upgrade database

Run from the backend project root with the virtual environment activated:

```powershell
alembic current
alembic upgrade head
python -m app.seed
```

Expected current revision: `0002_candidates`.

New tables:
- departments
- candidate_profiles
- exams (minimal records for assignment; full exam engine is a later phase)
- exam_candidates
- candidate_invitations

## 2. Create a department

`POST /api/v1/admin/departments`

```json
{
  "name": "Computer Science",
  "description": "CSE department"
}
```

## 3. List departments

`GET /api/v1/admin/departments`

## 4. List assignable exams

`GET /api/v1/admin/exams`

The seed command creates `GEA-2026-014` (Graduate Engineering Assessment) for the demo organization if it does not already exist.

## 5. Create a candidate

`POST /api/v1/admin/candidates`

```json
{
  "full_name": "Sneha Rao",
  "email": "sneha.rao@example.com",
  "candidate_code": "STU10234",
  "password": "ChangeThis!12345",
  "mobile": "+919876543210",
  "department_id": null,
  "exam_id": null
}
```

The `password` must be at least 12 characters. `department_id` and `exam_id` may be null/omitted. Use UUIDs returned by the department and exam endpoints when assigning them.

## 6. List/search candidates

`GET /api/v1/admin/candidates?page=1&page_size=20`

Optional query parameters: `search`, `status` (`invited`, `active`, `suspended`), `department_id`.

## 7. Get, update and deactivate

- `GET /api/v1/admin/candidates/{user_id}`
- `PATCH /api/v1/admin/candidates/{user_id}`
- `DELETE /api/v1/admin/candidates/{user_id}` (soft deactivation)

Example PATCH:

```json
{
  "full_name": "Sneha R Rao",
  "mobile": "+919876543210",
  "profile_status": "active"
}
```

## 8. Assign an exam

`POST /api/v1/admin/candidates/{user_id}/assign-exam`

```json
{
  "exam_id": "UUID_FROM_GET_ADMIN_EXAMS"
}
```

Duplicate assignments return HTTP 409. Exam and candidate must belong to the same organization.

## 9. Create and accept invitation

Create invitation (Admin JWT required):

`POST /api/v1/admin/candidates/{user_id}/invite`

The response includes a one-time `invitation_token` and expiry. The token is stored hashed in PostgreSQL. Email delivery is not implemented in this phase; use the token only for local API testing and do not log or share it publicly.

Accept invitation (public endpoint):

`POST /api/v1/invitations/accept`

```json
{
  "invitation_token": "TOKEN_RETURNED_BY_INVITE_ENDPOINT"
}
```

A successful acceptance marks the candidate verified and profile active. Tokens expire after seven days and cannot be reused.

## 10. CSV import

`POST /api/v1/admin/candidates/import-csv` as `multipart/form-data`, field name `file`.

Required CSV headers: `full_name,email,candidate_code,password`
Optional headers: `mobile,department`

Passwords in CSV must be 12+ characters. Departments must already exist. File limit: 2 MB. Duplicate email or candidate code is skipped and reported. Each CSV row is processed in a savepoint so a bad row does not roll back successful rows.

Example CSV:

```csv
full_name,email,candidate_code,password,mobile,department
Sneha Rao,sneha.rao@example.com,STU10234,ChangeThis!12345,+919876543210,Computer Science
Rahul Mehta,rahul.mehta@example.com,STU10235,ChangeThis!12346,+919876543211,Computer Science
```

## 11. Role authorization tests

Use an Admin access token for all `/admin/*` routes. Verify:
- Admin GET `/api/v1/admin/candidates` → 200
- Examiner GET `/api/v1/admin/candidates` → 403
- Candidate GET `/api/v1/admin/candidates` → 403
- Missing/invalid token → 401

## 12. Frontend integration

The included React frontend now loads the Candidates page from `GET /admin/candidates` and submits the Add/Invite Candidate form to `POST /admin/candidates`. If a department name is entered and does not exist, the UI creates it first. The exam selector uses backend exams returned by `GET /admin/exams`. The Candidates page also includes CSV import, invitation-token generation/copy, and soft deactivation. The invitation token is copied or shown for manual sharing; no email is sent because no email provider is configured yet. Candidate editing is available through the PATCH API and can be given a dedicated edit form in a later UI refinement.

## Scope boundary

The `exams` table in this migration is deliberately minimal and exists only to support candidate assignment. It is not the full examination-management schema or exam-taking engine. Those are later phases.
