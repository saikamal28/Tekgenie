# Frontend integration patch

This folder contains the existing role-based React frontend, with `src/services/api.ts` added and the login/logout flow wired to FastAPI.

1. Install frontend dependencies with `npm install`.
2. Copy `.env.example` to `.env`.
3. Start the backend first, seed demo users, and make sure API URL is correct.
4. Login page calls `POST /auth/login`; the session restore calls `GET /auth/me`; sign-out calls `POST /auth/logout`.
5. Admin dashboard, candidates, questions, exams and results still contain local/demo data unless their module APIs are explicitly connected in subsequent phases. The API client already exposes Phase 1 admin dashboard and user-management methods.

The frontend uses localStorage token storage for local development only. For production, use a secure HttpOnly refresh cookie and an appropriate CSRF strategy.
