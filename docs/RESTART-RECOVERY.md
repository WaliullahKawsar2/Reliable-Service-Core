# Railway API restart evidence

On 24 December 2026 the same synthetic order survived an API restart in rookieCoders / reliable-service-core / production. PostgreSQL stayed online. No fallback or rollback was needed. [Reproduction steps](DEPLOYMENT.md) · [Local database outage test](../EVIDENCE.md#verified-locally)

## Provenance

- Railway returned API deployment ID `86de9e31-5bbb-4365-a407-4e078fbc3b5f` for the restart. Both services reported SUCCESS afterward.
- The [test revision](https://github.com/WaliullahKawsar2/Reliable-Service-Core/commit/4cf2a2c503014ca33a2bebdf9b5da304666b2250) passed lint, compilation and 13 tests in two files. Its application and database sources match [the previously documented deployment source](https://github.com/WaliullahKawsar2/Reliable-Service-Core/commit/0e72ec71d176f3c1acec04835e0667edfe9a32a9). Railway metadata did not independently identify a Git SHA. No new build was deployed.
- The smoke process used the public HTTPS origin. Concurrent external probes used three-second timeouts. The reusable probe script was added after the run to reproduce this sampling method.

## Observed UTC timeline

| Time | /health | /ready | Observation |
| --- | --- | --- | --- |
| 16:03:31.840 | — | — | API restart requested |
| 16:03:39.099 | 200 | 200 | Last healthy sample before interruption |
| 16:03:43.943 | timeout | timeout | First failed sample |
| 16:03:45.834 | 502 | 502 | HTTP access unavailable |
| 16:03:47.731 | 502 | 502 | Startup underway |
| 16:03:49.600 | 502 | 502 | Still unavailable |
| 16:03:50.428 | — | — | Server logged listening |
| 16:03:51.465 | 502 | 502 | External traffic still failed |
| 16:03:53.412 | 200 | 200 | First healthy pair after failure |
| 16:04:21.630 | 200 | 200 | Last sample, no further failures |

Request to observed recovery took 21.572 seconds. This includes time before the interruption. Sampling cannot establish exact downtime. The 502 responses differ from the local database outage, where the running API returned 503 on readiness.

## Selected smoke output in order

```text
GET /ready 200 ready
POST /v1/orders 400 BAD_REQUEST
POST /v1/orders 201 PENDING v1
Order aa5ae2a8-9143-456c-be54-6daa7981ed00
POST /v1/orders 200 PENDING v1
POST /v1/orders 409 IDEMPOTENCY_CONFLICT
PATCH /v1/orders/aa5ae2a8-9143-456c-be54-6daa7981ed00/status 403 FORBIDDEN
POST /v1/orders/aa5ae2a8-9143-456c-be54-6daa7981ed00/cancel 200 CANCELLED v2
POST /v1/auth/logout 204
Restart the service, wait for readiness and press Enter.
GET /v1/orders/aa5ae2a8-9143-456c-be54-6daa7981ed00 401 UNAUTHORIZED
POST /v1/auth/refresh 401 UNAUTHORIZED
POST /v1/auth/login 200
GET /v1/orders/aa5ae2a8-9143-456c-be54-6daa7981ed00 200 CANCELLED v2
POST /v1/orders 200 CANCELLED v2
POST /v1/auth/logout 204
Verified current state and original ID: aa5ae2a8-9143-456c-be54-6daa7981ed00
```

Exit code 0. The [script](../scripts/smoke.mjs) also asserted that the creation timestamp matched the original and the entire retry response matched the saved order. Both old credentials failed before fresh login.
