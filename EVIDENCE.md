# Verification and handoff

[Repository](https://github.com/WaliullahKawsar2/Reliable-Service-Core) · [Verification suite](tests/integration/api.test.ts) · [Presenter guide](docs/WALKTHROUGH.md) · [Deployment instructions](docs/OPERATIONS.md)

## Verified locally

Windows, Node.js 22.17.0 and PostgreSQL 17 in Docker Compose. Use the [setup commands](README.md) to reproduce. Run `npm run check` for linting, compilation and the tests. The recorded run reported 2 test files and 13 passing tests. The lifecycle test exercises every pair of states under both roles. The integration suite uses real PostgreSQL transactions.

| Check | Observed result |
| --- | --- |
| Malformed and invalid input | Rejected. Corrected input created an order using the same key. |
| Concurrent authorized callers | One 201 and one 200, same ID and a single creation event. |
| Competing payloads | One 201 and one 409. |
| Authorization | Cross-owner read returned 404. Customer history access returned 403. |
| Forged tokens and cookie-only access | Both returned 401. Role injection failed. |
| Request limits | Oversized body returned 413. Spoofed forwarding headers did not bypass 429. |
| Session controls | Reusing a spent refresh token revoked the session. Expired and logged-out sessions failed. |
| State changes | One winner in the processing/cancellation race. Delivered orders rejected cancellation. |
| Audit failure | A test-only constraint rejected history insertion. The prior version survived and the next valid attempt succeeded. |

## HTTP recovery transcript

Selected output from `node scripts/restart-check.mjs` with the local Docker database. This run restarted both the API process and the PostgreSQL container.

```text
POST /v1/orders 400 BAD_REQUEST
POST /v1/orders 201 PENDING v1
Order a2cbc38a-b76d-4fb8-aa1a-f7b6b77985cb
POST /v1/orders 200 PENDING v1
POST /v1/orders 409 IDEMPOTENCY_CONFLICT
PATCH /v1/orders/a2cbc38a-b76d-4fb8-aa1a-f7b6b77985cb/status 403 FORBIDDEN
POST /v1/orders/a2cbc38a-b76d-4fb8-aa1a-f7b6b77985cb/cancel 200 CANCELLED v2
POST /v1/auth/logout 204
Readiness during outage 503
GET /v1/orders/a2cbc38a-b76d-4fb8-aa1a-f7b6b77985cb 401 UNAUTHORIZED
POST /v1/auth/refresh 401 UNAUTHORIZED
POST /v1/auth/login 200
GET /v1/orders/a2cbc38a-b76d-4fb8-aa1a-f7b6b77985cb 200 CANCELLED v2
POST /v1/orders 200 CANCELLED v2
```

A database read confirmed the order at version 2 with two history entries. The script also asserts that the timestamp and ID match the initial creation and that the replay matches the current GET.

## Self-review and fallback

**Worked.** A single database transaction protects order creation, and the same mechanism protects status and audit changes. The smoke script can repeat the lost-response scenario without showing credentials.

**Failed or incomplete.** The first test run exposed an OpenAPI path mismatch and duplicate test discovery. Both were corrected. Railway authentication was unavailable during local verification. No Railway result or video is claimed here.

**Next improvements.** Verify the proxy configuration and distributed request limits, add automated retention for expired session data, and rehearse recovery from backups. The [security notes](docs/SECURITY.md) describe token theft and trust boundaries.

**Fallback used.** Docker was initially unavailable. A temporary local PostgreSQL process was used during setup and stopped. The reported integration and recovery results used Docker Compose PostgreSQL 17. Local tests do not replace the required Railway demonstration.

## Submission checklist

Use `git rev-parse HEAD` to obtain the exact revision and compare it with the deployed commit. Supply the repository URL, SHA, public Railway URL, link to this handoff and recording URL in the submission form. Run the hosted smoke check before recording. Keep administrator credentials out of public artifacts.
