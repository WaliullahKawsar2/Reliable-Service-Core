import { readdir, readFile } from "node:fs/promises";
import { required } from "../src/config/env.js";
import { database, transaction } from "../src/plugins/database.js";
const pool = database(required("DATABASE_URL"));
try {
  await transaction(pool, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(864931)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (file text primary key)",
    );
    for (const file of (await readdir("db/migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      if (
        (await c.query("SELECT 1 FROM schema_migrations WHERE file=$1", [file]))
          .rowCount
      )
        continue;
      await c.query(await readFile("db/migrations/" + file, "utf8"));
      await c.query("INSERT INTO schema_migrations VALUES ($1)", [file]);
      console.log("Applied", file);
    }
  });
} finally {
  await pool.end();
}
