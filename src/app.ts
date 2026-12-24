import Fastify from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import jwt from "@fastify/jwt";
import { database } from "./plugins/database.js";
import { openapi } from "./plugins/openapi.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { orderRoutes } from "./modules/orders/orders.routes.js";
import { handleError, Problem } from "./middlewares/errors.js";
export async function buildApp(options: {
  secret: string;
  url: string;
  logger?: boolean;
}) {
  const app = Fastify({
    logger: options.logger
      ? {
          serializers: {
            req: (r) => ({ method: r.method, path: r.routeOptions?.url }),
          },
        }
      : false,
    bodyLimit: 32768,
    requestTimeout: 15000,
    requestIdHeader: false,
    ajv: {
      customOptions: {
        coerceTypes: false,
        removeAdditional: false,
        allErrors: false,
      },
    },
  });
  const db = database(options.url);
  db.on("error", () => app.log.error("Idle database connection lost"));
  app.decorate("db", db);
  app.decorateRequest("actor");
  app.addHook("onClose", async () => db.end());
  app.setErrorHandler(handleError);
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
  app.setNotFoundHandler({ preHandler: app.rateLimit() }, async () => {
    throw new Problem(404, "NOT_FOUND", "Route not found");
  });
  app.addHook("onRequest", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (
      ["POST", "PATCH"].includes(req.method) &&
      req.headers.origin &&
      req.headers.origin !== "https://" + req.headers.host &&
      req.headers.origin !== "http://" + req.headers.host
    )
      throw new Problem(403, "ORIGIN_DENIED", "Cross-origin writes disabled");
  });
  await app.register(jwt, {
    secret: options.secret,
    sign: {
      algorithm: "HS256",
      iss: "orders",
      aud: "orders-api",
      expiresIn: "15m",
    },
    verify: {
      algorithms: ["HS256"],
      allowedIss: "orders",
      allowedAud: "orders-api",
      requiredClaims: ["iss", "aud", "sub", "sid", "exp"],
    },
  });
  await openapi(app);
  app.get("/health", async () => ({ status: "ok" }));
  app.get("/ready", async () => {
    try {
      await db.query("SELECT version FROM order_status_history LIMIT 0");
      return { status: "ready" };
    } catch {
      throw new Problem(503, "NOT_READY", "Storage is not ready");
    }
  });
  await app.register(authRoutes, { prefix: "/v1/auth" });
  await app.register(orderRoutes, { prefix: "/v1" });
  return app;
}
