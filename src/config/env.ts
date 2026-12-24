import dotenv from "dotenv";
dotenv.config({ quiet: true });
export function required(name: string) {
  const value = process.env[name];
  if (!value?.trim()) throw new Error("Missing " + name);
  return value;
}
export function config() {
  const secret = required("JWT_SECRET");
  if (Buffer.byteLength(secret) < 32)
    throw new Error("JWT_SECRET must be at least 32 bytes");
  return {
    secret,
    url: required("DATABASE_URL"),
    port: Number(process.env.PORT || 3000),
  };
}
