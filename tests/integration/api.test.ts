import { test, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { required } from "../../src/config/env.js";
import { buildApp } from "../../src/app.js";
const url = required("TEST_DATABASE_URL");
if (
  !new URL(url).pathname.endsWith("_test") ||
  url === process.env.DATABASE_URL
)
  throw Error("Use a separate _test database");
const secret = randomUUID() + randomUUID();
const password = randomUUID();
const adminEmail = "admin-" + randomUUID() + "@example.test";
let app: Awaited<ReturnType<typeof buildApp>>;
const endpoint = "/v1/orders";
const items = [
  { productId: "keyboard", quantity: 2 },
  { productId: "mouse", quantity: 1 },
];
type Method = "GET" | "POST" | "PATCH";
function call(
  method: Method,
  path: string,
  token = "",
  payload?: object | string,
  key?: string,
  headers: Record<string, string> = {},
) {
  return app.inject({
    method,
    url: path,
    headers: {
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(payload ? { "content-type": "application/json" } : {}),
      ...(key ? { "idempotency-key": key } : {}),
      ...headers,
    },
    payload,
  });
}
const login = async (email: string) =>
  (await call("POST", "/v1/auth/login", "", { email, password })).json();
const refresh = (refreshToken: string) =>
  call("POST", "/v1/auth/refresh", "", { refreshToken });
let alice: string, bob: string, admin: string, owner: string;
const aliceEmail = randomUUID() + "@example.test";
beforeAll(async () => {
  const env = {
    ...process.env,
    DATABASE_URL: url,
    ADMIN_EMAIL: adminEmail,
    ADMIN_PASSWORD: password,
  };
  for (const file of ["migrate", "seed/admin", "seed/admin"])
    execFileSync(process.execPath, ["dist/db/" + file + ".js"], { env });
  app = await buildApp({ url, secret });
  const bobEmail = randomUUID() + "@example.test";
  for (const email of [bobEmail, aliceEmail]) {
    const res = await call("POST", "/v1/auth/register", "", {
      email,
      password,
    });
    expect(res.statusCode, res.body).toBe(201);
    owner = res.json().id;
  }
  alice = (await login(aliceEmail)).accessToken;
  bob = (await login(bobEmail)).accessToken;
  admin = (await login(adminEmail)).accessToken;
  expect(alice && bob && admin).toBeTruthy();
}, 30000);
afterAll(async () => {
  await app?.close();
});
test("readiness and OpenAPI", async () => {
  expect((await app.inject("/ready")).statusCode).toBe(200);
  expect(
    (await app.inject("/openapi.json")).json().paths[endpoint].post,
  ).toBeTruthy();
});
test("bad input never reserves a key", async () => {
  const key = randomUUID();
  expect((await call("POST", endpoint, alice, "{", key)).statusCode).toBe(400);
  expect((await call("POST", endpoint, alice, { items })).statusCode).toBe(400);
  for (const invalid of [
    [],
    [items[0], items[0]],
    [{ productId: "bad", quantity: -1 }],
    [{ productId: "bad", quantity: "1" }],
  ]) {
    const res = await call("POST", endpoint, alice, { items: invalid }, key);
    expect(res.statusCode, res.body).toBe(422);
  }
  expect((await call("POST", endpoint, alice, { items }, key)).statusCode).toBe(
    201,
  );
});
test("concurrent admin and customer share one key, different owner independent", async () => {
  const key = randomUUID();
  const results = await Promise.all([
    call("POST", endpoint, alice, { items }, key),
    call(
      "POST",
      endpoint,
      admin,
      { customerId: owner, items: [...items].reverse() },
      key,
    ),
  ]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 201]);
  const id = results[0].json().id;
  expect(results[1].json().id).toBe(id);
  const path = endpoint + "/" + id;
  expect((await call("GET", path + "/history", admin)).json()).toHaveLength(1);
  expect((await call("GET", path, bob)).statusCode).toBe(404);
  expect((await call("POST", endpoint, bob, { items }, key)).statusCode).toBe(
    201,
  );
  expect(
    (await call("POST", endpoint, alice, { items: items.slice(1) }, key))
      .statusCode,
  ).toBe(409);
  expect((await call("GET", path + "/history", alice)).statusCode).toBe(403);
});
test("racing different items yields one creation and one conflict", async () => {
  const key = randomUUID();
  const results = await Promise.all(
    [items, items.slice(1)].map((i) =>
      call("POST", endpoint, alice, { items: i }, key),
    ),
  );
  expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
});
test("a cancellation races processing without duplicate events", async () => {
  const key = randomUUID();
  const path =
    endpoint +
    "/" +
    (await call("POST", endpoint, alice, { items }, key)).json().id;
  const advance = (status: string, expectedVersion: number) =>
    call("PATCH", path + "/status", admin, { status, expectedVersion });
  expect((await advance("SHIPPED", 1)).statusCode).toBe(409);
  expect((await advance("CONFIRMED", 1)).statusCode).toBe(200);
  const cancel = (token: string, expectedVersion: number) =>
    call("POST", path + "/cancel", token, {
      expectedVersion,
      reason: "Mistake",
    });
  const race = await Promise.all([advance("PROCESSING", 2), cancel(alice, 2)]);
  expect(race.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  if (race[0].statusCode === 200) {
    expect((await cancel(alice, 3)).statusCode).toBe(409);
    expect((await cancel(admin, 3)).statusCode).toBe(200);
  }
  await app.close();
  app = await buildApp({ url, secret });
  const replay = await call("POST", endpoint, alice, { items }, key);
  expect(replay.statusCode).toBe(200);
  expect(replay.json().status).toBe("CANCELLED");
  expect((await call("GET", path + "/history", admin)).json()).toHaveLength(
    replay.json().version,
  );
});
test("audit failure rolls back, retry commits once and stale replay fails", async () => {
  const created = await call("POST", endpoint, alice, { items }, randomUUID());
  expect(created.statusCode).toBe(201);
  const { id } = created.json();
  console.log("POST", created.statusCode, id);
  const path = endpoint + "/" + id;
  const verify = async (version: number) => {
    const order = await call("GET", path, alice);
    const history = await call("GET", path + "/history", admin);
    expect(order.statusCode).toBe(200);
    expect(history.statusCode).toBe(200);
    const events = [
      { version: 1, status: "PENDING" },
      { version: 2, previousStatus: "PENDING", status: "CONFIRMED" },
    ].slice(0, version);
    expect(order.json()).toMatchObject({
      id,
      version,
      status: events[version - 1].status,
    });
    expect(history.json()).toMatchObject(events);
    console.log(
      "GET",
      order.statusCode,
      order.json().status,
      "v" + order.json().version,
      "history",
      history.json().length,
    );
  };
  await verify(1);
  const advance = () =>
    call("PATCH", path + "/status", admin, {
      expectedVersion: 1,
      status: "CONFIRMED",
    });
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Expected uuid");
  const constraint = "fail_" + id.replaceAll("-", "");
  await app.db.query(
    "ALTER TABLE order_status_history ADD CONSTRAINT " +
      constraint +
      " CHECK(order_id<>'" +
      id +
      "' OR version<2)",
  );
  try {
    const response = await advance();
    console.log(
      "PATCH v1 (fault enabled)",
      response.statusCode,
      response.json().error.code,
    );
    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe("INTERNAL_ERROR");
    expect(response.body).not.toContain(constraint);
    await verify(1);
  } finally {
    await app.db.query(
      "ALTER TABLE order_status_history DROP CONSTRAINT " + constraint,
    );
  }
  const retry = await advance();
  console.log(
    "PATCH v1 (fault removed)",
    retry.statusCode,
    retry.json().status,
  );
  expect(retry.statusCode).toBe(200);
  expect(retry.json()).toMatchObject({ id, status: "CONFIRMED", version: 2 });
  await verify(2);
  const stale = await advance();
  console.log("PATCH v1 (stale)", stale.statusCode, stale.json().error.code);
  expect(stale.statusCode).toBe(409);
  expect(stale.json().error.code).toBe("VERSION_CONFLICT");
  await verify(2);
});
test("rejects forged credentials, cookie-only requests, foreign origins and role injection", async () => {
  expect((await call("GET", endpoint, alice + "forged")).statusCode).toBe(401);
  expect(
    (
      await call("GET", endpoint, "", undefined, undefined, {
        cookie: "accessToken=" + alice,
      })
    ).statusCode,
  ).toBe(401);
  expect(
    (
      await call("POST", endpoint, alice, { items }, randomUUID(), {
        origin: "https://untrusted.example",
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await call("POST", "/v1/auth/register", "", {
        email: aliceEmail,
        password,
        role: "ADMIN",
      })
    ).statusCode,
  ).toBe(422);
  expect(
    (
      await call(
        "POST",
        endpoint,
        bob,
        { items, customerId: owner },
        randomUUID(),
      )
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await call(
        "POST",
        endpoint,
        bob,
        { items, extra: "x".repeat(33000) },
        randomUUID(),
      )
    ).statusCode,
  ).toBe(413);
});
test("reuse of rotated token revokes the session and logout survives restart", async () => {
  const first = await login(aliceEmail);
  const second = (await refresh(first.refreshToken)).json();
  expect(second.accessToken).toBeTruthy();
  expect((await refresh(first.refreshToken)).statusCode).toBe(401);
  expect((await call("GET", endpoint, second.accessToken)).statusCode).toBe(
    401,
  );
  const pair = await login(aliceEmail);
  expect(
    (await call("POST", "/v1/auth/logout", pair.accessToken)).statusCode,
  ).toBe(204);
  await app.close();
  app = await buildApp({ url, secret });
  expect((await call("GET", endpoint, pair.accessToken)).statusCode).toBe(401);
  expect((await refresh(pair.refreshToken)).statusCode).toBe(401);
  expect((await call("GET", endpoint, alice)).statusCode).toBe(200);
});
test("spoofed forwarding headers cannot bypass the login limit", async () => {
  for (let i = 0; i < 11; i++) {
    const res = await call("POST", "/v1/auth/login", "", {}, undefined, {
      "x-forwarded-for": "192.0.2." + i,
    });
    expect(res.statusCode).toBe(i === 10 ? 429 : 422);
  }
});
test("admin creation records the actor and advancing to delivery is final", async () => {
  const response = await call(
    "POST",
    endpoint,
    admin,
    { customerId: owner, items },
    randomUUID(),
  );
  expect(response.statusCode).toBe(201);
  const path = endpoint + "/" + response.json().id;
  const states = ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];
  for (const [i, status] of states.entries()) {
    const res = await call("PATCH", path + "/status", admin, {
      status,
      expectedVersion: i + 1,
    });
    expect(res.json().version).toBe(i + 2);
  }
  expect(
    (
      await call("POST", path + "/cancel", admin, {
        expectedVersion: 5,
        reason: "Too late",
      })
    ).statusCode,
  ).toBe(409);
  const events = (await call("GET", path + "/history", admin)).json();
  expect(events).toHaveLength(5);
  expect(events[0].actorId).not.toBe(owner);
  expect((await call("GET", path, alice)).json().status).toBe("DELIVERED");
  expect((await call("GET", endpoint + "?limit=1", alice)).json()).toHaveLength(
    1,
  );
});
test("expired database sessions cannot refresh or access orders", async () => {
  await app.close();
  app = await buildApp({ url, secret });
  const account = { email: randomUUID() + "@example.test", password };
  const created = await call("POST", "/v1/auth/register", "", account);
  const pair = await login(account.email);
  expect(pair.accessToken).toBeTruthy();
  await app.db.query("UPDATE sessions SET expires_at=now() WHERE user_id=$1", [
    created.json().id,
  ]);
  expect((await call("GET", endpoint, pair.accessToken)).statusCode).toBe(401);
  expect((await refresh(pair.refreshToken)).statusCode).toBe(401);
});
test("registration validates before saving and login checks the existing password", async () => {
  await app.close();
  app = await buildApp({ url, secret });
  const email = randomUUID() + "@example.test";
  const signup = (password: string) =>
    call("POST", "/v1/auth/register", "", { email, password });
  for (const value of [
    "a".repeat(11),
    " ".repeat(12),
    " " + "a".repeat(11),
    "a".repeat(11) + " ",
    "a".repeat(129),
  ]) {
    const result = await signup(value);
    expect(result.statusCode).toBe(422);
    expect(result.json().error.message).toContain("12–128");
  }
  expect(
    (await app.db.query("SELECT 1 FROM users WHERE email=$1", [email]))
      .rowCount,
  ).toBe(0);
  const valid = "a good phrase".slice(0, 12);
  expect((await signup(valid)).statusCode).toBe(201);
  const signin = (password: string) =>
    call("POST", "/v1/auth/login", "", { email, password });
  expect((await signin(valid)).statusCode).toBe(200);
  expect((await signin("short")).statusCode).toBe(401);
  const max = {
    email: randomUUID() + "@example.test",
    password: "x".repeat(128),
  };
  expect((await call("POST", "/v1/auth/register", "", max)).statusCode).toBe(
    201,
  );
  expect((await call("POST", "/v1/auth/login", "", max)).statusCode).toBe(200);
});
