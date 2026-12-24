import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createInterface } from "node:readline/promises";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:3000");
if (
  base.protocol !== "https:" &&
  !["localhost", "127.0.0.1"].includes(base.hostname)
)
  throw Error("HTTPS required");
async function check(method, path, expected, body, token, key) {
  const res = await fetch(new URL(path, base), {
    method,
    redirect: "error",
    headers: {
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(key ? { "idempotency-key": key } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const data = res.status === 204 ? {} : await res.json();
  console.log(
    method,
    path,
    res.status,
    data.error?.code || data.status || "",
    data.version ? "v" + data.version : "",
  );
  assert.equal(res.status, expected);
  return data;
}
const credentials = {
  email: randomUUID() + "@example.test",
  password: randomUUID(),
};
const key = randomUUID();
const order = {
  items: [
    { productId: "keyboard", quantity: 2 },
    { productId: "mouse", quantity: 1 },
  ],
};
await check("GET", "/ready", 200);
await check("POST", "/v1/auth/register", 201, credentials);
const login = () => check("POST", "/v1/auth/login", 200, credentials);
const session = await login();
const token = session.accessToken;
const create = (status, body = order, access = token) =>
  check("POST", "/v1/orders", status, body, access, key);
await create(400, "{");
const first = await create(201);
const path = "/v1/orders/" + first.id;
console.log("Order", first.id);
assert.equal((await create(200)).id, first.id);
await create(409, { items: [order.items[0]] });
await check(
  "PATCH",
  path + "/status",
  403,
  { status: "CONFIRMED", expectedVersion: 1 },
  token,
);
await check(
  "POST",
  path + "/cancel",
  200,
  { expectedVersion: 1, reason: "Walkthrough" },
  token,
);
await check("POST", "/v1/auth/logout", 204, undefined, token);
if (process.argv.includes("--pause")) {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  await terminal.question(
    "Restart the service, wait for readiness and press Enter. ",
  );
  terminal.close();
}
await check("GET", path, 401, undefined, token);
await check("POST", "/v1/auth/refresh", 401, {
  refreshToken: session.refreshToken,
});
const next = await login();
const saved = await check("GET", path, 200, undefined, next.accessToken);
const retry = await create(200, order, next.accessToken);
assert.equal(saved.id, first.id);
assert.equal(saved.status, "CANCELLED");
assert.equal(saved.version, 2);
assert.deepEqual(saved, retry);
assert.equal(retry.createdAt, first.createdAt);
await check("POST", "/v1/auth/logout", 204, undefined, next.accessToken);
console.log("Verified current state and original ID:", retry.id);
