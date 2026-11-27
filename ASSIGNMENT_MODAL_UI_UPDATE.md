# Multi-exam assignment modal UI update

Updated `frontend-reference/src/App.tsx` and `frontend-reference/src/styles.css`.

## Changes
- Fetches the candidate's existing assignment history when opening Assign examinations.
- Shows summary counts for already assigned, active assignments, and available published exams.
- Displays previously assigned exams with their status and attempts used.
- Replaces the native Ctrl/Command multi-select with a searchable list of published examinations and checkboxes.
- Preserves the existing `exam_ids` form field contract used by the FastAPI assignment handler.
- Improves modal width, spacing, scrolling, schedule field alignment, and responsive behavior.

## Run
From `frontend-reference`:

```powershell
npm ci
npm run dev
```

The assignment summary depends on the existing `GET /api/v1/admin/candidates/{candidate_user_id}/assignments` endpoint. Published examinations are loaded from the existing exams API.
