import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const random = () => randomBytes(32).toString("hex");
const pass = random();
const prefix = "postgresql://postgres:" + pass + "@127.0.0.1:55438/";
writeFileSync(
  ".env",
  [
    "POSTGRES_PASSWORD=" + pass,
    "DATABASE_URL=" + prefix + "orders",
    "TEST_DATABASE_URL=" + prefix + "orders_test",
    "JWT_SECRET=" + random(),
    "ADMIN_EMAIL=admin@example.test",
    "ADMIN_PASSWORD=" + random(),
    "PORT=3000",
    "",
  ].join("\n"),
  { flag: "wx", mode: 0o600 },
);
console.log("Created local .env. Keep its contents private.");
