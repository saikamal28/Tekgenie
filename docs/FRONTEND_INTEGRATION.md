# React integration — Phase 1

## 1. Vite environment
Create/update frontend `.env`:
```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
```
Restart the Vite dev server after editing `.env`.

## 2. Add API client
Copy `frontend-integration/api.ts` to your React app at `src/services/api.ts`.

## 3. Replace the demo login
In `src/App.tsx`, import:
```ts
import { authApi } from './services/api';
```
Replace the local hard-coded `handleLogin` with:
```ts
async function handleLogin(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  setLoginError('');
  try {
    const result = await authApi.login({
      email: loginEmail.trim().toLowerCase(),
      password: loginPassword,
      organization_slug: 'tekgenie-demo',
    });
    const mappedRole = result.user.roles.includes('admin') ? 'Admin'
    setRole(mappedRole);
    setAuthenticated(true);
    go(mappedRole === 'Candidate' ? 'Candidate home' : 'Dashboard');
    setCandidateStep(0);
    setCameraStatus('idle');
  } catch (error) {
    setLoginError(error instanceof Error ? error.message : 'Unable to sign in');
  }
}
```
For accounts that have multiple roles, choose the requested role after verifying it is present in `result.user.roles`; do not automatically elevate a user to admin. A robust version should map the selected role to the same lowercase role and check membership.

## 4. Replace sign out
```ts
async function signOut() {
  try { await authApi.logout(); } finally {
    setAuthenticated(false);
    setLoginError('');
    setLoginPassword('');
    setLoginRole('Admin');
    setLoginEmail('');
    setRole('Admin');
    setPage('Dashboard');
  }
}
```

## 5. Fetch admin dashboard data
Use `adminApi.dashboard()` from `src/services/api.ts`. Example:
```ts
const stats = await adminApi.dashboard();
```

## 6. Admin user management
Use:
- `adminApi.listUsers({page: 1, page_size: 20})`
- `adminApi.createUser({email, full_name, password, role})`
- `adminApi.updateUser(id, {full_name, is_active})`
- `adminApi.deactivateUser(id)`

This phase creates user accounts and assigns roles. Candidate-specific mobile, department, candidate ID, exam assignment, and invitation email require the next candidate-profile/invitation phase; do not silently discard those fields in your existing Add Candidate form.

## 7. Token storage warning
The sample API client stores access and refresh tokens in localStorage for local development. For production, move refresh tokens to Secure, HttpOnly, SameSite cookies, implement CSRF protection as appropriate, and keep access tokens short-lived.

## Candidate Management integration (Phase 2)

The updated `frontend-reference/src/App.tsx` imports `candidateApi` and uses the live API for the Admin Candidates page:
- Candidate list: `GET /admin/candidates`
- Candidate creation: `POST /admin/candidates`
- Department lookup/create: `GET/POST /admin/departments`
- Exam options: `GET /admin/exams`
- CSV import: `POST /admin/candidates/import-csv`
- Invitation token: `POST /admin/candidates/{user_id}/invite`
- Soft deactivation: `DELETE /admin/candidates/{user_id}`

Candidate edit is available in the API (`PATCH /admin/candidates/{user_id}`); a dedicated edit modal is a later UI refinement. Invitation generation does not send email. The one-time token is copied to the clipboard or displayed in a prompt for manual local testing.
