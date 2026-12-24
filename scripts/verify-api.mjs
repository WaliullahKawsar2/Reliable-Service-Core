import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "dotenv";

const target = process.argv[2] ?? "local";
assert.ok(["local", "railway"].includes(target), "Choose local or railway");
const { BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = parse(
  readFileSync(".env.admin-" + target),
);
const base = new URL(BASE_URL);
assert.ok(
  target === "local"
    ? ["localhost", "127.0.0.1"].includes(base.hostname)
    : base.protocol === "https:" && base.hostname.endsWith(".up.railway.app"),
);
assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD);
console.log("Testing", base.origin);
async function request(method, path, status, { token, body, key } = {}) {
  const res = await fetch(new URL(path, base), {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const json = res.status === 204 ? {} : await res.json();
  console.log(method, path, res.status, json.status ?? json.error?.code ?? "");
  assert.equal(res.status, status, method + " " + path + " expected " + status);
  return json;
}
const post = (path, status, options) => request("POST", path, status, options);
const get = (path, status, token) => request("GET", path, status, { token });
const auth = "/v1/auth/",
  orders = "/v1/orders";
const credentials = {
  email: randomUUID() + "@example.test",
  password: randomUUID(),
};
const key = randomUUID(),
  body = { items: [{ productId: "keyboard", quantity: 2 }] };
await get("/health", 200);
await get("/ready", 200);
await get(orders, 401);
const user = await post(auth + "register", 201, { body: credentials });
const sessions = new Set();
const login = async (body) => {
  const pair = await post(auth + "login", 200, { body });
  sessions.add(pair.accessToken);
  return pair;
};
try {
  const initial = await login(credentials);
  const pair = await post(auth + "refresh", 200, {
    body: { refreshToken: initial.refreshToken },
  });
  sessions.delete(initial.accessToken);
  const token = pair.accessToken;
  sessions.add(token);
  const admin = (await login({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }))
    .accessToken;
  await post(orders, 400, { key, token, body: "{" });
  await post(orders, 422, { key, token, body: { items: [] } });
  const order = await post(orders, 201, { token, key, body });
  const path = orders + "/" + order.id;
  assert.equal((await post(orders, 200, { token, key, body })).id, order.id);
  await post(orders, 409, {
    token,
    key,
    body: { items: [{ productId: "keyboard", quantity: 3 }] },
  });
  assert.ok((await get(orders, 200, token)).some((o) => o.id === order.id));
  assert.equal((await get(path, 200, token)).customerId, user.id);
  const update = { status: "CONFIRMED", expectedVersion: 1 };
  await request("PATCH", path + "/status", 403, { token, body: update });
  await request("PATCH", path + "/status", 200, { token: admin, body: update });
  await request("PATCH", path + "/status", 409, { token: admin, body: update });
  await post(path + "/cancel", 200, {
    token,
    body: { reason: "API walkthrough", expectedVersion: 2 },
  });
  await get(path + "/history", 403, token);
  const history = await get(path + "/history", 200, admin);
  assert.deepEqual(
    history.map((e) => e.status),
    ["PENDING", "CONFIRMED", "CANCELLED"],
  );
  assert.equal(
    (await post(orders, 200, { token, key, body })).status,
    "CANCELLED",
  );
  await post(auth + "logout", 204, { token });
  sessions.delete(token);
  await get(path, 401, token);
  await post(auth + "refresh", 401, {
    body: { refreshToken: pair.refreshToken },
  });
} finally {
  for (const token of sessions) await post(auth + "logout", 204, { token });
}
console.log("PASS: all 12 endpoints verified");
