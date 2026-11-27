# Result visibility and mandatory device checks

## Implemented in this update
- Candidate result history endpoint returns only results where `published_at` is not null.
- Candidate submission response no longer includes score, percentage, or pass/fail outcome.
- Admin-only `POST /api/v1/admin/results/{result_id}/publish` sets `published_at`; candidate results become visible after publication.
- Candidate must grant access to both camera and microphone. The browser keeps both tracks active through the exam and blocks the start action unless both tracks are live.
- Candidate gets a local camera preview during the examination.

## Important limitation: administrator live video
The current backend has session/event metadata endpoints but does not implement a media transport or recording service. A browser camera preview is local to the candidate and is **not** visible to administrators. Do not describe the current Live Monitoring screen as live video.

For actual administrator live viewing and recording, deploy a WebRTC media service such as LiveKit (recommended) or an equivalent SFU. The production flow should be: candidate obtains a short-lived room token from FastAPI after an active attempt is created; candidate publishes camera + microphone to a per-attempt room; authorized admin/examiner receives a read-only token; the media service records to object storage under an explicit retention policy; FastAPI stores recording metadata and audit events. Do not expose API secrets in the browser. Configure HTTPS, candidate consent, access logs, retention/deletion, and role-based access before enabling recording.

## Test
1. Candidate starts system check and denies either camera or microphone: start button remains disabled.
2. Grant both permissions: start button becomes enabled.
3. Submit an exam: candidate sees only a submission acknowledgement, not the score.
4. As admin, list results and call `POST /api/v1/admin/results/{result_id}/publish`.
5. Candidate refreshes portal: only then does the exam appear in result history.
