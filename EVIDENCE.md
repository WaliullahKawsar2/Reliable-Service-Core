# Verification and handoff

## Railway API restart

On 24 December 2026 the first healthy pair of probes after interruption arrived 21.6 seconds after the restart request. One timeout and four HTTP 502 responses per endpoint preceded recovery. The same cancelled order survived, including its creation timestamp. Both revoked credentials failed. [Read the timeline and smoke output](docs/RESTART-RECOVERY.md), [budget limitations](docs/BUDGET.md) and [design tradeoffs](docs/DESIGN-DECISIONS.md). [Download the walkthrough](https://github.com/WaliullahKawsar2/Reliable-Service-Core/releases/download/railway-recovery/Railway.mp4).

[Repository](https://github.com/WaliullahKawsar2/Reliable-Service-Core) · [Verification suite](tests/integration/api.test.ts) · [Presenter guide](docs/WALKTHROUGH.md) · [Deployment instructions](docs/OPERATIONS.md)

## Failed confirmation and recovery

Local Docker PostgreSQL 17, Fastify injection. [Reproduce the test and review remaining risks](docs/FAILURE-RECOVERY.md). The recorded walkthrough shows this sequence at 03:08–03:33. The injected failure ran locally only.

Selected stdout from `npm run test:recovery` in execution order, with repeated Vitest headings omitted.

```text
POST 201 1a53577d-ea61-497e-8ea0-315c0b2b8619
GET 200 PENDING v1 history 1
PATCH v1 (fault enabled) 500 INTERNAL_ERROR
GET 200 PENDING v1 history 1
PATCH v1 (fault removed) 200 CONFIRMED
GET 200 CONFIRMED v2 history 2
PATCH v1 (stale) 409 VERSION_CONFLICT
GET 200 CONFIRMED v2 history 2
Test Files  1 passed (1)
Tests  1 passed | 11 skipped (12)
```

The focused filter selected one integration test. The separate `npm run check` run passed ESLint, TypeScript compilation and all 13 tests across two files. The expanded test replaces the earlier rollback-only checks.

## Verified on Railway

[Live API documentation](https://api-production-4fb304a9.up.railway.app/docs/) · [Readiness](https://api-production-4fb304a9.up.railway.app/ready) · [Deployed application source](https://github.com/WaliullahKawsar2/Reliable-Service-Core/commit/0e72ec71d176f3c1acec04835e0667edfe9a32a9)

The rookieCoders production service passed all 12 HTTP endpoints using `node scripts/verify-api.mjs railway`. The [test guide](TESTING.md) covers both roles. Health and storage readiness returned 200. Registration returned 201. Login and refresh returned 200. The order test rejected malformed JSON and empty items, created one order, replayed it and rejected a conflicting request. Both list and detail returned 200.

A customer received 403 on the status update. The administrator confirmed the order, a stale update returned 409, and the customer cancelled it. Admin history contained PENDING, CONFIRMED and CANCELLED. Retrying creation returned CANCELLED. Logout returned 204 and the previous access and refresh tokens both returned 401. The restart test below ran locally.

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

**Failed or incomplete.** The first test run exposed an OpenAPI path mismatch and duplicate test discovery. Both were corrected. The initial Railway deployment passed process health while readiness returned 503. Running the repeatable migrations and seed before API startup restored readiness. Railway denied access to billing reports. No alternative hosting was used for the API restart.

**Next improvements.** Verify the proxy configuration and distributed request limits, add automated retention for expired session data, and rehearse recovery from backups. The [security notes](docs/SECURITY.md) describe token theft and trust boundaries.

**Fallback used.** Docker was initially unavailable. A temporary local PostgreSQL process was used during setup and stopped. The reported integration and recovery results used Docker Compose PostgreSQL 17. Local tests do not replace the required Railway demonstration.

## Submission checklist

Use `git rev-parse HEAD` to obtain the exact revision and compare it with the deployed commit. Supply the repository URL, SHA, public Railway URL, link to this handoff and recording URL in the submission form. Run the hosted smoke check before recording. Keep administrator credentials out of public artifacts.
