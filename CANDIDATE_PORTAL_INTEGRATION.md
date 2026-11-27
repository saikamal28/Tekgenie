# Candidate Portal integration update

## What changed

- Invitation acceptance now requires `new_password`, hashes it with the project's existing `hash_password()` helper, verifies the account, and activates the candidate profile.
- Candidate assigned-exam listing now includes schedule, pass percentage, latest attempt status, and attempt ID. The query is scoped to the authenticated candidate and organization.
- Added `GET /api/v1/candidate/exams/results` for the authenticated candidate's own result history.
- Replaced the hard-coded Candidate Portal demonstration questions and fake submission with calls to the existing examination engine APIs.
- Candidate Portal now loads the signed-in candidate name, assigned exams and result history; starts/resumes an assigned published exam; saves selected answers using question IDs; calculates remaining time from the server-provided expiry timestamp; submits to the backend; and refreshes results.
- Admin candidate exam listing remains separate and unchanged.

## API flow

1. `POST /api/v1/invitations/accept` with `{ "invitation_token": "...", "new_password": "12+ characters" }`
2. Candidate signs in using `POST /api/v1/auth/login` with role `candidate`.
3. `GET /api/v1/candidate/exams`
4. `POST /api/v1/candidate/exams/{exam_id}/start`
5. `PUT /api/v1/candidate/exams/attempts/{attempt_id}/answers/{question_id}` with `{ "answer": { "option_id": "..." } }`
6. `POST /api/v1/candidate/exams/attempts/{attempt_id}/submit`
7. `GET /api/v1/candidate/exams/results`

## Important operational notes

- `EMAIL_MODE=console` does not send email. It prints the activation URL in the backend terminal. Configure a real SMTP provider and `EMAIL_MODE=gmail` (or the supported SMTP mode in your configuration) to deliver invitations.
- Only published exams can be started. Draft assignments remain visible but cannot be launched.
- The existing scoring engine evaluates MCQ answers using `correct_answer.option_id`. Other question types need matching scoring logic before they can be assessed correctly.
- The camera control checks browser permission only. It does not stream, record, or provide AI face detection. Do not represent this UI check as active proctoring.
- The backend compile check passed with `python -m compileall -q app`. Frontend production build could not be verified in this environment because the dependency installation was incomplete and TypeScript reported missing installed type packages. Run `npm ci` and `npm run build` locally before deployment.
