import type { Pool, PoolClient } from "pg";
import type { Actor } from "../../middlewares/authenticate.js";
export async function activeUser(db: Pool, sid: string, id: string) {
  return (
    await db.query<Actor>(
      "SELECT u.id,u.role,s.id sid FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND s.revoked_at IS NULL AND s.expires_at>now()",
      [sid, id],
    )
  ).rows[0];
}
export const registerUser = async (
  db: Pool,
  email: string,
  passwordHash: string,
) =>
  (
    await db.query(
      "INSERT INTO users(email,password_hash) VALUES($1,$2) ON CONFLICT(email) DO NOTHING RETURNING id,email,role",
      [email, passwordHash],
    )
  ).rows[0];
export const findUser = async (db: Pool, email: string) =>
  (await db.query("SELECT id,password_hash FROM users WHERE email=$1", [email]))
    .rows[0];
export const openSession = async (db: PoolClient, id: string) =>
  (
    await db.query("INSERT INTO sessions(user_id) VALUES ($1) RETURNING id", [
      id,
    ])
  ).rows[0].id as string;
export const saveToken = (db: PoolClient, sid: string, digest: string) =>
  db.query("INSERT INTO refresh_tokens(session_id,digest) VALUES($1,$2)", [
    sid,
    digest,
  ]);
export const lockToken = async (db: PoolClient, digest: string) =>
  (
    await db.query(
      "SELECT s.id,s.user_id,t.consumed_at FROM sessions s JOIN refresh_tokens t ON t.session_id=s.id WHERE t.digest=$1 AND s.revoked_at IS NULL AND s.expires_at>now() FOR UPDATE OF s,t",
      [digest],
    )
  ).rows[0];
export const consume = (db: PoolClient, digest: string) =>
  db.query("UPDATE refresh_tokens SET consumed_at=now() WHERE digest=$1", [
    digest,
  ]);
export const revoke = (db: PoolClient | Pool, sid: string) =>
  db.query("UPDATE sessions SET revoked_at=now() WHERE id=$1", [sid]);
