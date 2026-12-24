import type { FastifyRequest, FastifyReply } from "fastify";
import type { Credentials } from "./auth.schemas.js";
import * as service from "./auth.service.js";
type Input = FastifyRequest<{ Body: Credentials }>;
export async function register(req: Input, reply: FastifyReply) {
  return reply.code(201).send(await service.register(req.server.db, req.body));
}
function respond(
  req: FastifyRequest,
  pair: { sub: string; sid: string; refreshToken: string },
) {
  const { sub, sid, refreshToken } = pair;
  return {
    accessToken: req.server.jwt.sign({ sub, sid }),
    refreshToken,
    expiresIn: 900,
  };
}
export async function login(req: Input) {
  return respond(req, await service.login(req.server.db, req.body));
}
export async function refresh(
  req: FastifyRequest<{ Body: { refreshToken: string } }>,
) {
  return respond(
    req,
    await service.refresh(req.server.db, req.body.refreshToken),
  );
}
export async function logout(req: FastifyRequest, reply: FastifyReply) {
  await service.logout(req.server.db, req.actor.sid);
  return reply.code(204).send();
}
