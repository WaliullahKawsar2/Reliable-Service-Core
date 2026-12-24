# Reliable Service Core

**[Live Railway restart results](docs/RESTART-RECOVERY.md)** · [Deployment](docs/DEPLOYMENT.md) · [Budget](docs/BUDGET.md) · [Design decisions](docs/DESIGN-DECISIONS.md) · [Download the deployment walkthrough](https://github.com/WaliullahKawsar2/Reliable-Service-Core/releases/download/railway-recovery/Railway.mp4)

[Live Swagger UI](https://api-production-4fb304a9.up.railway.app/docs/) · [Hosted readiness](https://api-production-4fb304a9.up.railway.app/ready)

**[Test all 12 endpoints](TESTING.md)** with one command or follow the Postman and Swagger walkthrough.

**[Reproduce a failed order confirmation](docs/FAILURE-RECOVERY.md)** with `npm run test:recovery` after local setup. See the [captured failure and retry](EVIDENCE.md#failed-confirmation-and-recovery).

A TypeScript order API for a simple failure case. PostgreSQL commits an order, but the client loses the HTTP response. Retrying the same purchase returns the saved order, even after the app restarts or an administrator cancels it.

[System design](docs/SYSTEM.md) · [API and examples](docs/API.md) · [Operations](docs/OPERATIONS.md) · [Security](docs/SECURITY.md) · [Presenter notes](docs/WALKTHROUGH.md) · [Evidence](EVIDENCE.md)

## Run locally

Use Node.js 22.17 or newer, npm and Docker Compose v2 or newer. Start Docker Desktop. The following commands work from the repository root in PowerShell and Bash.

```sh
npm ci
node scripts/setup.mjs
docker compose up -d --wait
docker compose exec -T postgres createdb -U postgres orders_test
npm run build
npm run release
npm start
```

Run setup and database creation once. Setup generates private local credentials and refuses to overwrite an existing `.env`. Compose exposes PostgreSQL on loopback port 55438. Release runs migrations and seeds an admin. Rerunning it preserves existing records and credentials.

Open [Swagger UI](http://localhost:3000/docs/) or [OpenAPI JSON](http://localhost:3000/openapi.json). Use synthetic data. The API listens on port 3000 by default. For development, `npm run dev` restarts on source changes.

## Verify the behavior

In another terminal, run the following commands.

```sh
npm run check
npm run smoke
```

The first command lints, compiles, and runs unit and integration tests using the separate `orders_test` database. The second uses real HTTP and writes a synthetic customer and cancelled order to the running service. It prints status codes and the order ID without printing tokens.

For an outage demonstration, run `node scripts/restart-check.mjs` on a dedicated local Compose instance. It **stops and restarts the project database**, temporarily interrupting all clients. It launches a separate API process on port 33489 and verifies a cancelled order and session revocation after restarting both processes.

## What to look for

| Request | Expected result |
| --- | --- |
| First valid purchase | 201 and a PENDING order at version 1 |
| Retry with the same items in any order | 200 and the same ID |
| Change quantity under the same key | 409 and no mutation |
| Retry after cancellation | 200 and the current CANCELLED state |
| Reuse a logged-out session | 401 even after a restart |

This is a practice service. Product IDs are external references. Order acceptance confirms storage only. The service does not reserve inventory, charge a payment method or verify email ownership. See the [release checklist](docs/OPERATIONS.md) before exposing a deployment.
