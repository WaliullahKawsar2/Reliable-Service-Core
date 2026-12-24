# Presenter guide

## Recorded recovery chapter · 03:08–03:33

The exported video ends with a local PostgreSQL integration test. For a live demonstration, follow the [recovery setup](FAILURE-RECOVERY.md) and run `npm run test:recovery`. Keep the first PATCH and its 500 visible. Compare the reads immediately before and after it. Both show one creation event and a pending order at version 1.

Explain why the retry still uses version 1. Removing the fault lets confirmation commit once. The same request now conflicts because the order is already at version 2. Point out that the final history count stays at two. A database rollback cannot undo an external charge.

## Before recording

Use the [setup instructions](../README.md) and [system diagram](SYSTEM.md). Run the full test suite first. Use synthetic accounts. Close password managers and private tabs. Avoid displaying .env, bearer tokens, refresh responses, administrator credentials or raw deployment logs.

Prepare three views. Open this repository at the system diagram, a terminal with the smoke check, and a terminal with passed tests. Prepare Railway in a separate private window if demonstrating a deployed restart. Label the environment accurately. Record last, after the tested revision and its evidence are ready.

## Optional five-minute live walkthrough

### 0:00–0:40 · Start with a lost response

**Say** “Imagine you submit an order and the connection drops. You cannot tell whether the server saved the purchase. This API lets you safely retry the same purchase and discover its current state.”

**Show** the component diagram. Trace a request from route through middleware, controller, service and repository. Explain that PostgreSQL owns durable state. Mention Fastify schemas as the source for input validation and OpenAPI.

### 0:40–1:40 · Create and retry

**Run** `npm run smoke -- --pause` against the running service. The command pauses after logout. Scroll back to the beginning. Alternatively run `node scripts/restart-check.mjs` on the isolated local Compose instance for an automated outage demonstration.

**Say** “The client generates one key per intended purchase. Invalid JSON returns 400 without reserving the key. The corrected request returns 201. The retry returns 200 and the same ID. No second order or audit event is created.”

**Show** the unique constraint in the migration. Point out that a customer and an administrator acting for that customer share the key. Two different customers can use the same key independently.

### 1:40–2:25 · Demonstrate the conflict

**Show** the 409 IDEMPOTENCY_CONFLICT line. Compare two products with a retry containing just one product. Explain that rearranging identical items is safe because comparison uses product IDs and quantities.

**Say** “If two requests arrive together, PostgreSQL chooses one creator. The other request reads the committed row and compares its items. If a write fails before commit, PostgreSQL rolls it back.”

### 2:25–3:25 · Explain authority and history

**Show** the 403 on a customer attempting an admin transition, then the permitted cancellation. Open the lifecycle diagram and the integration test for an audit failure.

**Say** “This customer owns the order but cannot confirm it. They can cancel before processing. The update checks the previous version and saves a history row in the same transaction. A stale change loses the race. A failed history insert leaves the order unchanged.”

For a longer explanation, show the admin history response in a separate authenticated demo with sensitive values hidden. Explain why actor ID can differ from owner ID.

### 3:25–4:25 · Restart and verify

**Do** restart the API while the smoke script waits. For local manual use, stop npm start in its own terminal and run it again. Check readiness and press Enter in the smoke terminal. If using the automated local restart script, show the recorded 503 and recovery output instead.

**Say** “The revoked tokens still fail after restart. A fresh login can read the original order. Retrying creation returns CANCELLED at version 2 with the same ID. Retry never reopens the purchase.”

### 4:25–5:00 · Close with proof and limitations

Show the latest check output, verified commit and evidence document. State where the checks ran. Mention that stored orders reference external product IDs and that the rate limiter is local to one process. Describe any deployment or verification gap honestly.

## Questions worth rehearsing

- **Why keep product lines immutable?** They are the reference for retry comparison. Corrections use cancellation and a new key where permitted.
- **Why use a session lookup with JWTs?** A signed token proves issuance. A live session check allows immediate logout and enforces current account permissions.
- **Can a stolen token be detected immediately?** A copied access token can work until expiry or revocation. Reuse of a spent refresh token signals a problem and revokes that session.
- **Why use two concurrency mechanisms?** A unique constraint prevents duplicate creation. A version check prevents stale changes to an existing order.
- **What if the demo fails?** Show the actual failure, use the matching automated test to explain expected behavior and label any local fallback. Never describe local output as deployed evidence.
