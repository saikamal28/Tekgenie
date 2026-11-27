# TekGenie – Admin Frontend

React + TypeScript + Vite frontend-only prototype.

## Run
```bash
npm install
npm run dev
```

## Updated in this package
- Results page: search, status filter, clear filters, export filtered CSV, open candidate result details, download an individual result CSV, mark completed results as reviewed.
- Invite candidate modal: responsive two-column fields, scrollable modal, required full name / candidate ID / email / temporary password, email and ID duplicate checks, exam assignment from current non-completed exams, updates local exam candidate count.
- Question editor and invite modal fit smaller screens with internal scrolling.
- All data remains in browser localStorage. Invitation email delivery and real exam result calculations require backend integration.


## Single role-based login (frontend demo)


| Role | Email | Password |
|---|---|---|
| Admin | admin@tekgenie.com | Admin@123 |
| Candidate | candidate@tekgenie.com | Candidate@123 |

Selecting a role auto-fills the matching demo account. After sign-in, the application opens the role-specific workspace. Use the sign-out icon in the top bar to return to the shared login page.

**Security note:** This is only a frontend demonstration. The demo credentials are checked in browser code and are not secure authentication. Before production, replace this with server-side authentication, password hashing, session/token handling, role-based authorization, and protected API routes.
