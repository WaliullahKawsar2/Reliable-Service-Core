# Failed confirmation and safe recovery

An administrator confirms a pending order. The database accepts the order update, then rejects the audit entry. If the first write survived, the order would say CONFIRMED with no record of who confirmed it.

## Reproduce locally

Follow [local setup](../README.md#run-locally) through the creation of `orders_test`. Reuse that database if it already exists. Check that `TEST_DATABASE_URL` points to a dedicated local database ending in `_test`, separate from `DATABASE_URL`. The test alters a table and may briefly block other writers. Never run it on a shared or deployed database.

```sh
docker compose up -d --wait
npm run build
npm run test:recovery
```

The [integration test](../tests/integration/api.test.ts) runs migrations, creates test users and uses Fastify injection against real PostgreSQL. No running HTTP server or production credentials are needed. The focused command skips unrelated tests. Run `npm run check` for the full suite.

## Follow a single order

The test creates a fresh order. A temporary CHECK constraint rejects history versions 2 and above for that order alone. The [order service](../src/modules/orders/orders.service.ts) writes the status and history in [one transaction](../src/plugins/database.ts). The test removes the constraint in a finally block. No fault switch exists in the deployed API.

Every PATCH targets `/v1/orders/{id}/status` with the same administrator and body.

```json
{ "status": "CONFIRMED", "expectedVersion": 1 }
```

| Step | HTTP result | Independent GET | Audit history |
| --- | --- | --- | --- |
| Create | 201 | PENDING v1 | Creation |
| First PATCH with audit failure | 500 INTERNAL_ERROR | PENDING v1 | Creation only |
| Remove constraint and retry | 200 | CONFIRMED v2 | Creation and one confirmation |
| Repeat with stale version 1 | 409 VERSION_CONFLICT | CONFIRMED v2 | Same two events |

The test checks ordered versions and statuses, including the previous status of the confirmation. The first 500 is an expected API failure. Hiding it would remove the evidence that rollback was exercised. See the [captured run](../EVIDENCE.md#failed-confirmation-and-recovery).

## Decide whether to retry

An HTTP error alone cannot tell a client whether a commit occurred. Read the order and history after connectivity returns. If the intended change already happened, stop. If the original state and version remain and the fault is resolved, retry with the original version. On a conflict, reload and reconsider the action. Automatically substituting a newer version could overwrite another decision.

For creation, reuse the same owner, Idempotency-Key and order details. A different key can create a duplicate purchase.

## What remains unsafe

- A transaction cannot reverse a payment or unsend email. Before adding these integrations, use a transactional outbox and deduplicate deliveries at the receiver.
- An outage blocks writes. Restart checks establish persistence across restarts. They do not prove recovery after disk loss. Rehearse restoring backups separately.
- Rate limits apply per process. Multiple replicas can increase the effective allowance.
- A stolen access token can be used until expiry or session revocation. See [session and trust boundaries](SECURITY.md).
