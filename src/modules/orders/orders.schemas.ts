import { Type as T, type Static } from "@sinclair/typebox";
const strict = { additionalProperties: false };
const uuid = T.String({ format: "uuid" });
const version = T.Integer({ minimum: 1, maximum: 2147483647 });
const item = T.Object(
  {
    productId: T.String({ pattern: "^[a-zA-Z0-9_-]{1,64}$" }),
    quantity: T.Integer({ minimum: 1, maximum: 100000 }),
  },
  strict,
);
const items = T.Array(item, { minItems: 1, maxItems: 100 });
export const createBody = T.Object(
  { customerId: T.Optional(uuid), items },
  strict,
);
export type Create = Static<typeof createBody>;
export const params = T.Object({ id: uuid }, strict);
export const headers = T.Object({
  "idempotency-key": T.String({ pattern: "^[A-Za-z0-9._:-]{1,128}$" }),
});
export const change = T.Object(
  {
    status: T.Union(
      ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"].map((s) =>
        T.Literal(s),
      ),
    ),
    expectedVersion: version,
  },
  strict,
);
export const cancel = T.Object(
  {
    reason: T.String({ minLength: 1, maxLength: 500, pattern: "\\S" }),
    expectedVersion: version,
  },
  strict,
);
export const order = T.Object({
  id: uuid,
  customerId: uuid,
  status: T.String(),
  version,
  items,
  createdAt: T.String(),
  updatedAt: T.String(),
});
export const page = T.Object(
  {
    limit: T.Optional(T.String({ pattern: "^([1-9][0-9]?|100)$" })),
    offset: T.Optional(T.String({ pattern: "^[0-9]{1,6}$" })),
  },
  strict,
);
export const history = T.Array(
  T.Object({
    version,
    actorId: uuid,
    previousStatus: T.Union([T.Null(), T.String()]),
    status: T.String(),
    reason: T.Union([T.Null(), T.String()]),
    changedAt: T.String(),
  }),
);
