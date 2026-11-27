# TekGenie API Reference — Phases 1–7

Base URL: `http://127.0.0.1:8000/api/v1`
Interactive docs: `http://127.0.0.1:8000/docs`
Authentication: `Authorization: Bearer <access_token>`


## Phase 1 — Authentication and Admin
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/auth/login` | Public | Login and issue token pair |
| POST | `/auth/refresh` | Refresh token | Rotate refresh token |
| POST | `/auth/logout` | Authenticated | Revoke refresh token |
| GET | `/auth/me` | Authenticated | Current account |
| GET | `/auth/permissions` | Authenticated | Current permissions |
| GET | `/admin/dashboard` | Admin | Organization dashboard metrics |
| GET/POST | `/admin/users` | Admin | List/create users |
| GET/PATCH/DELETE | `/admin/users/{user_id}` | Admin | Read/update/deactivate user |
| GET | `/admin/roles` | Admin | Roles |
| GET | `/admin/audit-logs` | Admin | Audit history |
| GET | `/admin/settings` | Admin | Organization settings |
| PUT | `/admin/settings/{key}` | Admin | Update setting |

## Phase 2 — Candidate Management
| Method | Endpoint | Access |
|---|---|---|
| GET/POST | `/admin/departments` | Admin |
| GET/POST | `/admin/exams` | Admin |
| POST | `/admin/candidates` | Admin |
| GET | `/admin/candidates` | Admin |
| GET/PATCH/DELETE | `/admin/candidates/{user_id}` | Admin |
| POST | `/admin/candidates/{user_id}/assign-exam` | Admin |
| POST | `/admin/candidates/{user_id}/invite` | Admin |
| POST | `/admin/candidates/import-csv` | Admin |
| POST | `/invitations/accept` | Public token |

## Phase 3 — Examination Management
| Method | Endpoint | Access |
|---|---|---|
| PATCH | `/admin/exams/{exam_id}` | Admin |
| POST | `/admin/exams/{exam_id}/publish` | Admin |
| POST | `/admin/exams/{exam_id}/questions` | Admin |

## Phase 4 — Question Bank
| Method | Endpoint | Access |
|---|---|---|
| DELETE | `/admin/questions/{question_id}` | Admin |

MCQ question options are JSON objects with stable `id` and `text` keys. `correct_answer` is `{ "option_id": "..." }`. Candidate exam payloads intentionally omit correct answers.

## Phase 5 — Exam Engine
| Method | Endpoint | Access |
|---|---|---|
| GET | `/candidate/exams` | Candidate |
| POST | `/candidate/exams/{exam_id}/start` | Candidate |
| PUT | `/candidate/exams/attempts/{attempt_id}/answers/{question_id}` | Candidate |
| POST | `/candidate/exams/attempts/{attempt_id}/submit` | Candidate |

The current evaluator supports single-answer MCQs only. It autosaves only when the frontend calls the answer endpoint. A candidate may resume an in-progress attempt; submitted attempts cannot be restarted.

## Phase 6 — Proctoring event intake
| Method | Endpoint | Access |
|---|---|---|
| POST | `/candidate/proctor/sessions/{attempt_id}/events` | Candidate |

This phase stores browser/client-reported events such as `tab_switch`, `fullscreen_exit`, `camera_unavailable`, `multiple_faces_detected`, or `face_not_detected`. This API is **not an AI face-detection implementation**, does not stream video, and does not independently verify client-reported events. A browser SDK, model inference service, secure media transport, consent and retention controls are still required for genuine AI proctoring.

## Phase 7 — Results and reports
| Method | Endpoint | Access |
|---|---|---|

Results are generated when a candidate submits an attempt. Current automatic grading covers MCQ only. Essay/code/manual marking and result publishing workflows are not included.

## Security / production checklist
- Replace demo credentials and rotate `SECRET_KEY`.
- Use HTTPS and production-grade secret management.
- Move refresh tokens to Secure, HttpOnly, SameSite cookies and implement CSRF controls.
- Configure rate limiting, login throttling, email delivery, backups and monitoring.
- Add retention/deletion policies and explicit consent for any webcam/audio processing.
- Do not treat client-submitted proctoring events as proof of misconduct.
- Run integration tests against a disposable PostgreSQL database before deployment.
