import type { FastifyInstance } from "fastify";
import swagger from "@fastify/swagger";
import ui from "@fastify/swagger-ui";
export async function openapi(app: FastifyInstance) {
  await app.register(swagger, {
    transformObject(doc) {
      if (!("openapiObject" in doc)) return doc.swaggerObject;
      const { openapiObject } = doc;
      for (const item of Object.values(openapiObject.paths ?? {})) {
        for (const operation of [item?.get, item?.post, item?.patch]) {
          if (!operation?.responses) continue;
          operation.responses.default = {
            description:
              "Failure with a machine-readable code, message and request ID. See docs/API.md for recovery steps.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    error: {
                      type: "object",
                      properties: {
                        code: { type: "string" },
                        message: { type: "string" },
                        requestId: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          };
        }
      }
      return openapiObject;
    },
    openapi: {
      info: {
        title: "Reliable Service Core",
        version: "1.0.0",
        description:
          "For order creation send Idempotency-Key. Only administrators supply customerId. Use synthetic data.",
      },
      components: {
        securitySchemes: {
          bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        },
      },
    },
  });
  await app.register(ui, {
    routePrefix: "/docs",
    staticCSP: true,
    uiConfig: { persistAuthorization: false, validatorUrl: null },
  });
  app.get("/openapi.json", { schema: { hide: true } }, async () =>
    app.swagger(),
  );
}
