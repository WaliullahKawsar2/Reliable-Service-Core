# Test all 12 API endpoints

**Hosted service** [Swagger UI](https://api-production-4fb304a9.up.railway.app/docs/) · [OpenAPI](https://api-production-4fb304a9.up.railway.app/openapi.json). In Postman set `baseUrl` to `https://api-production-4fb304a9.up.railway.app`. Use the private Railway credentials for admin steps.

This guide uses a disposable customer and an administrator. The automatic check leaves one cancelled order and its audit trail per successful run. Use synthetic data. Keep passwords and tokens out of screenshots, commits and shared Postman collections.

## Quick verification

From the project root, with the app running and its local admin handoff available, run this command.

```sh
node scripts/verify-api.mjs local
```

A successful run ends with **PASS: all 12 endpoints verified**. The 400, 401, 403, 409 and 422 responses during this run are intentional. Each response is checked against its expected status. If a check fails, the script stops at the affected step.

| Target | Base URL | Private handoff | Command |
| --- | --- | --- | --- |
| Local | http://localhost:3000 | `.env.admin-local` | `node scripts/verify-api.mjs local` |
| Railway | Use the verified HTTPS domain | `.env.admin-railway` | `node scripts/verify-api.mjs railway` |

For a fresh checkout, follow [README](README.md) first. Create the selected ignored handoff file with three lines named `BASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`, each followed by an equals sign and its value. Use the account seeded for that environment. The optional `ADMIN_ID` is for reference. Login uses email. Never send the local password to a hosted service. Only use the Railway command after checking the domain belongs to your deployment.

## Manual verification in Postman or Swagger

Use [local Swagger UI](http://localhost:3000/docs/) or open `/docs/` on the deployed host. In Postman create a private environment with a `baseUrl` variable set to the chosen server without a trailing slash. Prefix each path with `{{baseUrl}}`. Choose **Body → raw → JSON** for JSON requests.

### 1. Check availability

- **GET /health** should return 200 and `ok`.
- **GET /ready** should return 200 and `ready`. A 503 here means storage or the schema needs attention.

### 2. Create a customer and sign in

Use **No Auth** for these requests. Choose a fresh email for each run. Use the same credentials for both calls.

```json
{"email":"tester-001@example.test","password":"Example-only-9325"}
```

1. **POST /v1/auth/register** returns 201. Save the customer ID. The password must be 12–128 characters without leading or trailing whitespace. A 409 means the email already exists.
2. **POST /v1/auth/login** returns 200 with accessToken and refreshToken. Keep both private.
3. **POST /v1/auth/refresh** with `{"refreshToken":"<current refresh token>"}` returns a new pair. Replace both values immediately. Reusing the spent refresh token revokes the session.

Set **Authorization → Bearer Token** on order requests. Paste just the latest accessToken without quotes or a Bearer prefix. In Swagger use **Authorize** instead. Maintain separate customer and admin tokens. A Swagger login does not sign Postman in.

### 3. Prove safe retries

**POST /v1/orders** as the customer. Set the header `Idempotency-Key` to a fresh fixed value such as `demo-001`. Keep it identical for all retries of this purchase. Omit customerId.

```json
{"items":[{"productId":"keyboard","quantity":2}]}
```

| Action | Expected |
| --- | --- |
| Send once | 201, PENDING, version 1. Save the order ID. |
| Send again | 200 with the same ID |
| Change quantity to 3 using that key | 409 IDEMPOTENCY_CONFLICT |
| Use quantity 0 | 422 INVALID_INPUT |
| Restore quantity 2 | 200 with the original order |
| GET /v1/orders | 200 with the customer's list |
| GET /v1/orders/{id} | 200 with that order |

Replace `{id}` with the order UUID. The order ID, customer ID and idempotency key have different purposes. A dynamic Postman GUID changes on each send. Generate it once and save the value to demonstrate replay.

### 4. Test permissions, updates and cancellation

Log in separately with the private admin email and password. Use the access token of the role indicated for each row.

| Role | Method and route | Body | Result |
| --- | --- | --- | --- |
| Customer | PATCH /v1/orders/{id}/status | `{"status":"CONFIRMED","expectedVersion":1}` | 403 |
| Admin | PATCH /v1/orders/{id}/status | Same body | 200, CONFIRMED, version 2 |
| Admin | PATCH /v1/orders/{id}/status | Same body again | 409 VERSION_CONFLICT |
| Customer | POST /v1/orders/{id}/cancel | `{"reason":"Testing","expectedVersion":2}` | 200, CANCELLED, version 3 |
| Customer | GET /v1/orders/{id}/history | None | 403 |
| Admin | GET /v1/orders/{id}/history | None | 200, three events |

Repeat the original create request with the original key and quantity 2. Expect 200 and CANCELLED at version 3. For a new purchase choose a new key. An admin creating on behalf of someone must include the target customerId in the body.

### 5. Verify logout

**POST /v1/auth/logout** with the customer bearer token and no body returns 204. Keep that old token in the request temporarily and repeat **GET /v1/orders**. Expect 401. The corresponding refresh token must also fail. Log the administrator out separately.

## Troubleshooting and deeper checks

- **401 on orders** — Sign in on the same host. Check a single Authorization header is sent. Use accessToken, not refreshToken. Access tokens expire after 15 minutes.
- **409 on first send** — Check whether you reused a key for a different order. Reload the order before retrying a versioned update.
- **429** — Wait for the Retry-After interval. Repeated test runs can reach the login limit.
- **Local tests** — Run `npm run check` against the dedicated test database for lifecycle, concurrency, invalid input and rollback coverage.
- **Recovery** — On an isolated local Compose stack, `node scripts/restart-check.mjs` deliberately interrupts PostgreSQL and restarts the API. For Railway use the [hosted smoke procedure](docs/OPERATIONS.md). Never interrupt a shared database for a demo.

[System design](docs/SYSTEM.md) · [Security notes](docs/SECURITY.md) · [Presenter guide](docs/WALKTHROUGH.md)
