import type { FastifyInstance } from "fastify";
import { Type as T } from "@sinclair/typebox";
import { authenticate, requireAdmin } from "../../middlewares/authenticate.js";
import * as s from "./orders.schemas.js";
import * as controller from "./orders.controller.js";
export async function orderRoutes(app: FastifyInstance) {
  app.addHook("onRequest", authenticate);
  const base = { tags: ["Orders"], security: [{ bearer: [] }] };
  const one = { ...base, params: s.params, response: { 200: s.order } };
  app.post(
    "/orders",
    {
      schema: {
        ...base,
        headers: s.headers,
        body: s.createBody,
        response: { 201: s.order, 200: s.order },
      },
    },
    controller.create,
  );
  app.get(
    "/orders",
    {
      schema: {
        ...base,
        querystring: s.page,
        response: { 200: T.Array(s.order) },
      },
    },
    controller.list,
  );
  app.get("/orders/:id", { schema: one }, controller.get);
  app.patch<{
    Params: { id: string };
    Body: { expectedVersion: number; status: string };
  }>(
    "/orders/:id/status",
    {
      preHandler: requireAdmin,
      schema: { ...one, body: s.change, summary: "Advance one step (admin)" },
    },
    controller.change,
  );
  app.post(
    "/orders/:id/cancel",
    { schema: { ...one, body: s.cancel } },
    controller.cancel,
  );
  app.get<{ Params: { id: string } }>(
    "/orders/:id/history",
    {
      preHandler: requireAdmin,
      schema: {
        ...one,
        response: { 200: s.history },
        summary: "Audit trail (admin)",
      },
    },
    controller.history,
  );
}
