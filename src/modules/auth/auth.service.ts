import { randomBytes, createHash } from "node:crypto";
import { hash, verify } from "argon2";
import type { Pool, PoolClient } from "pg";
import { Problem, unauthorized } from "../../middlewares/errors.js";
import { transaction } from "../../plugins/database.js";
import * as repo from "./auth.repository.js";
import type { Credentials } from "./auth.schemas.js";
const dummy = hash(randomBytes(32));
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export async function register(db: Pool, input: Credentials) {
  const user = await repo.registerUser(
    db,
    input.email.toLowerCase(),
    await hash(input.password),
  );
  if (!user)
    throw new Problem(
      409,
      "ACCOUNT_CONFLICT",
      "Unable to register this address",
    );
  return user;
}
async function issue(c: PoolClient, sub: string, sid: string) {
  const refreshToken = randomBytes(32).toString("base64url");
  await repo.saveToken(c, sid, digest(refreshToken));
  return { sub, sid, refreshToken };
}
export async function login(db: Pool, input: Credentials) {
  const user = await repo.findUser(db, input.email.toLowerCase());
  const valid = await verify(
    user?.password_hash ?? (await dummy),
    input.password,
  );
  if (!valid || !user) throw unauthorized();
  return transaction(db, async (c) =>
    issue(c, user.id, await repo.openSession(c, user.id)),
  );
}
export async function refresh(db: Pool, token: string) {
  const key = digest(token);
  const pair = await transaction(db, async (c) => {
    const row = await repo.lockToken(c, key);
    if (!row) return null;
    // Commit revocation before reporting the replay to the client.
    if (row.consumed_at) {
      await repo.revoke(c, row.id);
      return null;
    }
    await repo.consume(c, key);
    return issue(c, row.user_id, row.id);
  });
  if (!pair) throw unauthorized();
  return pair;
}
export const logout = repo.revoke;
