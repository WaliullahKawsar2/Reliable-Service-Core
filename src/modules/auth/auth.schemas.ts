import { Type as T, type Static } from "@sinclair/typebox";
export const credentials = T.Object(
  {
    email: T.String({ format: "email", maxLength: 254 }),
    password: T.String({ minLength: 12, maxLength: 128 }),
  },
  { additionalProperties: false },
);
export type Credentials = Static<typeof credentials>;
export const refreshBody = T.Object(
  { refreshToken: T.String({ pattern: "^[A-Za-z0-9_-]{43}$" }) },
  { additionalProperties: false },
);
export const tokens = T.Object({
  accessToken: T.String(),
  refreshToken: T.String(),
  expiresIn: T.Number(),
});
