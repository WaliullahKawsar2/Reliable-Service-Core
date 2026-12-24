# API reference and guided example

Start with [interactive OpenAPI](http://localhost:3000/docs/) for editable schemas. Use the same host as the service. Send JSON with `Content-Type: application/json`. Use `Authorization: Bearer <accessToken>` on all order routes and logout. In Swagger's Authorize dialog enter just the access token. Never put tokens in URLs or recordings.

## Identity

| Method and path | Body | Result |
| --- | --- | --- |
| POST /v1/auth/register | email and password (12–128 characters, no leading or trailing whitespace) | 201 with id, normalized email and CUSTOMER role. Invalid input returns 422 before saving. |
| POST /v1/auth/login | email and existing password, exactly as registered | 200 with accessToken, refreshToken, expiresIn in seconds. Incorrect credentials return 401. |
| POST /v1/auth/refresh | refreshToken | 200 with a new pair. Discard the old refresh token. |
| POST /v1/auth/logout | No body. Send bearer authorization. | 204 and session revoked |

Registration rejects unknown fields including role. To create test sessions without displaying secrets in PowerShell, run the following in a fresh terminal.

```powershell
$base = 'http://localhost:3000'
$body = @{email = "$([guid]::NewGuid())@example.test"; password = [guid]::NewGuid().ToString()} | ConvertTo-Json
$customer = Invoke-RestMethod "$base/v1/auth/register" -Method Post -ContentType application/json -Body $body
$pair = Invoke-RestMethod "$base/v1/auth/login" -Method Post -ContentType application/json -Body $body
$headers = @{ Authorization = "Bearer $($pair.accessToken)"; 'Idempotency-Key' = [guid]::NewGuid().ToString() }
$order = '{"items":[{"productId":"keyboard","quantity":2},{"productId":"mouse","quantity":1}]}'
$created = Invoke-RestMethod "$base/v1/orders" -Method Post -Headers $headers -ContentType application/json -Body $order
$created
Invoke-RestMethod "$base/v1/orders" -Method Post -Headers $headers -ContentType application/json -Body $order
```

The first response is 201, the second 200. Both include the same id, customerId, items, status, version, createdAt and updatedAt. Keys allow 1–128 letters, digits, periods, underscores, colons or hyphens. Generate one per purchase. An admin creating for this customer adds the UUID from `$customer.id` as `customerId`. A customer must omit that field.

## Order operations

| Method and path | Who | Request |
| --- | --- | --- |
| POST /v1/orders | Customer or admin | Idempotency-Key plus 1–100 distinct items. Admin must supply customerId. |
| GET /v1/orders?limit=20&offset=0 | Both | Newest first. Limit 1–100, offset 0–999999. Customers see only their own. |
| GET /v1/orders/{id} | Owner or admin | Read the latest version before any update. |
| PATCH /v1/orders/{id}/status | Admin | `{"status":"CONFIRMED","expectedVersion":1}` |
| POST /v1/orders/{id}/cancel | Owner or admin within the allowed stages | `{"reason":"Incorrect quantity","expectedVersion":1}` |
| GET /v1/orders/{id}/history | Admin | Events in version order, including actor and reason. |

Product IDs are case-sensitive and contain 1–64 letters, digits, hyphens or underscores. Each quantity is an integer from 1 to 100000. Unknown product references are accepted. An order starts at version 1. A success increments the version. A cancellation reason must contain non-whitespace text and fit in 500 characters.

```powershell
$path = "$base/v1/orders/$($created.id)"
$cancel = @{reason='Incorrect quantity';expectedVersion=$created.version} | ConvertTo-Json
Invoke-RestMethod "$path/cancel" -Method Post -Headers $headers -ContentType application/json -Body $cancel
Invoke-RestMethod "$base/v1/orders" -Method Post -Headers $headers -ContentType application/json -Body $order
Invoke-RestMethod "$base/v1/auth/logout" -Method Post -Headers $headers
```

Expect CANCELLED at version 2 on both order calls. Logout returns no body. For a separate administrator demonstration use the seeded account in a private session. Create a fresh order, then advance one step at a time using the returned version. See the [transition diagram](SYSTEM.md).

## Handling failures

```json
{"error":{"code":"IDEMPOTENCY_CONFLICT","message":"Key already used for different items","requestId":"req-7"}}
```

| HTTP | Meaning and next step |
| --- | --- |
| 400 | Fix malformed JSON or the missing or invalid key. |
| 401 | Check credentials. Refresh an expired access token or log in after logout or token reuse. |
| 403 / 404 | Check role and ownership. An inaccessible order looks missing. |
| 409 | Compare items for IDEMPOTENCY_CONFLICT. Reload on VERSION_CONFLICT. Check lifecycle on INVALID_TRANSITION. ACCOUNT_CONFLICT means registration failed for an existing address. |
| 413 / 415 / 422 | Keep JSON under 32 KiB, use the JSON content type and correct the invalid field. |
| 429 | Wait for Retry-After before trying again. |
| 500 / 503 | Record the request ID, check readiness and retry creation with the original key after recovery. |

Public GET routes include `/health`, `/ready`, `/docs/` and `/openapi.json`. The readiness route checks storage and returns 503 if the schema is unavailable.
