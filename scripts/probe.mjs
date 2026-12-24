import { setTimeout as sleep } from "node:timers/promises";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:3000");
if (
  base.protocol !== "https:" &&
  !["localhost", "127.0.0.1"].includes(base.hostname)
)
  throw Error("Use HTTPS for remote probes");

async function probe(path, expected) {
  try {
    const response = await fetch(new URL(path, base), {
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    const body = await response.json().catch(() => null);
    const ok = response.status === 200 && body?.status === expected;
    return {
      ok,
      result: ok ? "200 " + expected : response.status + " unexpected",
    };
  } catch (error) {
    return { ok: false, result: error.name };
  }
}

const watch = process.argv.includes("--watch");
const start = performance.now();
do {
  const [health, ready] = await Promise.all([
    probe("/health", "ok"),
    probe("/ready", "ready"),
  ]);
  console.log(
    new Date().toISOString(),
    "/health",
    health.result,
    "/ready",
    ready.result,
  );
  process.exitCode = health.ok && ready.ok ? 0 : 1;
  if (!watch || performance.now() - start >= 115000) break;
  await sleep(1800);
} while (true);
