import type { FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { Problem, unauthorized } from "./errors.js";
import { activeUser } from "../modules/auth/auth.repository.js";
export type Actor = { id: string; role: "CUSTOMER" | "ADMIN"; sid: string };
declare module "fastify" {
  interface FastifyInstance {
    db: Pool;
  }
  interface FastifyRequest {
    actor: Actor;
  }
}
export async function authenticate(req: FastifyRequest) {
  let token: { sub: string; sid: string; exp: number };
  try {
    token = await req.jwtVerify<typeof token>();
  } catch {
    throw unauthorized();
  }
  if (!token.sub || !token.sid || !token.exp) throw unauthorized();
  const user = await activeUser(req.server.db, token.sid, token.sub);
  if (!user) throw unauthorized();
  req.actor = user;
}
export async function requireAdmin(req: FastifyRequest) {
  if (req.actor.role !== "ADMIN")
    throw new Problem(403, "FORBIDDEN", "Administrator required");
}
