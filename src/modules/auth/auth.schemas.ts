import { Type as T, type Static } from "@sinclair/typebox";
const email = T.String({ format: "email", maxLength: 254 });
const strict = { additionalProperties: false };
export const passwordRule =
  "Use 12–128 characters. Leading and trailing whitespace is not allowed.";
export const registration = T.Object(
  {
    email,
    password: T.String({
      minLength: 12,
      maxLength: 128,
      pattern: "^\\S[\\s\\S]*\\S$",
      description: passwordRule,
      writeOnly: true,
    }),
  },
  strict,
);
// Existing credentials must remain usable if signup policy changes.
export const loginBody = T.Object(
  {
    email,
    password: T.String({ minLength: 1, maxLength: 128, writeOnly: true }),
  },
  strict,
);
export type Credentials = Static<typeof loginBody>;
export const refreshBody = T.Object(
  { refreshToken: T.String({ pattern: "^[A-Za-z0-9_-]{43}$" }) },
  { additionalProperties: false },
);
export const tokens = T.Object({
  accessToken: T.String(),
  refreshToken: T.String(),
  expiresIn: T.Number(),
});
