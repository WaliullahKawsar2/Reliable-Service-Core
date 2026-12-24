# Railway deployment and operator checks

The existing production project runs one Fastify API and PostgreSQL with a persistent volume. The public [API documentation](https://api-production-4fb304a9.up.railway.app/docs/) exposes the workflow. Only the API needs a public HTTP address.

## Before a change

1. Check the [budget boundary](BUDGET.md). Confirm the Railway CLI targets rookieCoders, reliable-service-core, production and api. Record the current successful deployment ID.
2. Run `npm run check` locally against the dedicated test database. Compare application source, dependencies, migrations and [Railway configuration](../railway.json) with the active build. Restarting reuses the deployed artifact. Deploy a new build only when runtime changes require one.
3. Keep credentials in Railway variables as described in [Operations](OPERATIONS.md). The server checks the signing secret and database URL at startup. Release runs migrations and the administrator seed. The npm prestart hook repeats these checks on process startup. Keep both repeatable.

## Rehearse an API restart

Use a maintenance window. The smoke test writes a synthetic customer and order. In PowerShell set the origin in both terminals.

```powershell
$env:BASE_URL = 'https://api-production-4fb304a9.up.railway.app'
node scripts/probe.mjs
```

Require 200 with `ok` from /health and 200 with `ready` from /ready. Readiness checks access to the history table. In terminal one run `node scripts/smoke.mjs --pause`. Leave it open at the prompt so the original credentials and key stay in memory.

In terminal two run the following only after confirming the target. This interrupts API traffic.

```powershell
[datetime]::UtcNow.ToString("o")
railway restart --service api --yes --json
node scripts/probe.mjs --watch
```

The watcher samples both routes for about two minutes. Each request has a three-second timeout. The exit status describes the final sample. Keep earlier failures and verify the restart in Railway logs even if no sample failed. After the new process starts and both probes recover, resume terminal one. Compare with the [recorded run](RESTART-RECOVERY.md).

If readiness is still failing after 120 seconds, preserve the output. Inspect startup, connection and migration errors before resuming. Keep PostgreSQL online. Restore the last compatible API build only for an identified regression. Repeat the checks and disclose unresolved failures.
