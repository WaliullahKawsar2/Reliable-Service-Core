import { Pool, type PoolClient } from "pg";
export const database = (connectionString: string) =>
  new Pool({
    connectionString,
    connectionTimeoutMillis: 4000,
    statement_timeout: 10000,
  });
export async function transaction<T>(
  db: Pool,
  fn: (client: PoolClient) => Promise<T>,
) {
  const client = await db.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const value = await fn(client);
    await client.query("COMMIT");
    return value;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw err;
  } finally {
    client.release(discard);
  }
}
