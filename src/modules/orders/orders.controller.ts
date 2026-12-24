import type { FastifyRequest, FastifyReply } from "fastify";
import type { Create } from "./orders.schemas.js";
import * as service from "./orders.service.js";
type ById = { Params: { id: string } };
export async function create(
  req: FastifyRequest<{ Body: Create }>,
  reply: FastifyReply,
) {
  const result = await service.create(
    req.server.db,
    req.actor,
    req.headers["idempotency-key"] as string,
    req.body,
  );
  return reply.code(result.created ? 201 : 200).send(result.order);
}
export async function get(req: FastifyRequest<ById>) {
  return service.get(req.server.db, req.actor, req.params.id);
}
export async function history(req: FastifyRequest<ById>) {
  return service.history(req.server.db, req.params.id);
}
export async function list(
  req: FastifyRequest<{ Querystring: { limit?: string; offset?: string } }>,
) {
  return service.list(
    req.server.db,
    req.actor,
    Number(req.query.limit ?? 20),
    Number(req.query.offset ?? 0),
  );
}
export async function change(
  req: FastifyRequest<
    ById & { Body: { expectedVersion: number; status: string } }
  >,
) {
  return service.transition(
    req.server.db,
    req.actor,
    req.params.id,
    req.body.expectedVersion,
    req.body.status,
  );
}
export async function cancel(
  req: FastifyRequest<
    ById & { Body: { expectedVersion: number; reason: string } }
  >,
) {
  return service.transition(
    req.server.db,
    req.actor,
    req.params.id,
    req.body.expectedVersion,
    "CANCELLED",
    req.body.reason,
  );
}
