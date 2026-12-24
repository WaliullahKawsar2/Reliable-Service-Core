import { hash } from "argon2";
import { required } from "../../src/config/env.js";
import { database } from "../../src/plugins/database.js";
const email = required("ADMIN_EMAIL").trim().toLowerCase();
const password = required("ADMIN_PASSWORD");
if (
  password.length < 12 ||
  password.length > 128 ||
  !/^\S+@\S+\.\S+$/.test(email)
)
  throw Error("Check admin email and password (12–128 characters)");
const pool = database(required("DATABASE_URL"));
try {
  await pool.query(
    "INSERT INTO users(email,password_hash,role) VALUES($1,$2,'ADMIN') ON CONFLICT(email) DO NOTHING",
    [email, await hash(password)],
  );
  if (
    (await pool.query("SELECT role FROM users WHERE email=$1", [email])).rows[0]
      .role !== "ADMIN"
  )
    throw Error("Seed address belongs to a customer");
  console.log("Administrator verified");
} finally {
  await pool.end();
}
