import type { FastifyInstance } from "fastify";
import { Type as T } from "@sinclair/typebox";
import { authenticate } from "../../middlewares/authenticate.js";
import * as handlers from "./auth.controller.js";
import { credentials, refreshBody, tokens } from "./auth.schemas.js";
export async function authRoutes(app: FastifyInstance) {
  const tags = ["Authentication"];
  const config = { rateLimit: { max: 10, timeWindow: "1 minute" } };
  app.post(
    "/register",
    {
      config,
      schema: {
        tags,
        body: credentials,
        response: {
          201: T.Object({
            id: T.String(),
            email: T.String(),
            role: T.String(),
          }),
        },
      },
    },
    handlers.register,
  );
  app.post(
    "/login",
    { config, schema: { tags, body: credentials, response: { 200: tokens } } },
    handlers.login,
  );
  app.post(
    "/refresh",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { tags, body: refreshBody, response: { 200: tokens } },
    },
    handlers.refresh,
  );
  app.post(
    "/logout",
    {
      onRequest: authenticate,
      schema: { tags, security: [{ bearer: [] }], response: { 204: T.Null() } },
    },
    handlers.logout,
  );
}
