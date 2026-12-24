// Local only. Opt in explicitly because this interrupts the Compose database.
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import "dotenv/config";
import assert from "node:assert/strict";
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55438");
assert.equal(url.pathname, "/orders");
const env = {
  ...process.env,
  PORT: "33489",
  BASE_URL: "http://127.0.0.1:33489",
};
let child;
async function start() {
  child = spawn(process.execPath, ["dist/src/server.js"], {
    env,
    windowsHide: true,
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 60; i++) {
    await wait(250);
    if (child.exitCode !== null) throw Error("API stopped unexpectedly");
    if (
      await fetch(env.BASE_URL + "/ready")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
  }
  throw Error("API failed readiness");
}
async function stop() {
  if (child && child.exitCode === null) {
    const exit = once(child, "exit");
    child.kill();
    await exit;
  }
}
try {
  await start();
  const smoke = spawn(process.execPath, ["scripts/smoke.mjs", "--pause"], {
    env,
    windowsHide: true,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const done = once(smoke, "exit");
  try {
    for await (const chunk of smoke.stdout) {
      process.stdout.write(chunk);
      if (chunk.toString().includes("press Enter")) {
        execFileSync("docker", ["compose", "stop", "postgres"], {
          stdio: "inherit",
        });
        const response = await fetch(env.BASE_URL + "/ready");
        assert.equal(response.status, 503);
        console.log("Readiness during outage", response.status);
        await stop();
        execFileSync("docker", ["compose", "up", "-d", "--wait", "postgres"], {
          stdio: "inherit",
        });
        await start();
        smoke.stdin.end("\n");
      }
    }
    assert.equal((await done)[0], 0);
  } finally {
    if (smoke.exitCode === null) smoke.kill();
  }
} finally {
  await stop();
}
