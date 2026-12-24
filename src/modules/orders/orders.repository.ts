import type { Pool, PoolClient } from "pg";
import type { Create } from "./orders.schemas.js";
type Db = Pool | PoolClient;
const view = `SELECT o.id,o.customer_id AS "customerId",o.status,o.version,
o.created_at AS "createdAt",o.updated_at AS "updatedAt",
(SELECT json_agg(json_build_object('productId',product_id,'quantity',quantity) ORDER BY product_id)
 FROM order_items WHERE order_id=o.id) items FROM orders o`;
export async function insert(
  c: PoolClient,
  owner: string,
  actor: string,
  key: string,
) {
  return (
    await c.query(
      "INSERT INTO orders(customer_id,creator_id,idempotency_key) VALUES($1,$2,$3) ON CONFLICT(customer_id,idempotency_key) DO NOTHING RETURNING id",
      [owner, actor, key],
    )
  ).rows[0]?.id;
}
export const customerExists = async (c: PoolClient, owner: string) =>
  (
    await c.query("SELECT 1 FROM users WHERE id=$1 AND role='CUSTOMER'", [
      owner,
    ])
  ).rowCount;
export const byKey = async (c: PoolClient, owner: string, key: string) =>
  (
    await c.query(view + " WHERE o.customer_id=$1 AND o.idempotency_key=$2", [
      owner,
      key,
    ])
  ).rows[0];
export const saveItems = (c: PoolClient, id: string, items: Create["items"]) =>
  c.query(
    "INSERT INTO order_items SELECT $1,product,qty FROM unnest($2::text[],$3::int[]) AS i(product,qty)",
    [id, items.map((i) => i.productId), items.map((i) => i.quantity)],
  );
export const get = async (db: Db, id: string, owner: string | null) =>
  (
    await db.query(
      view + " WHERE o.id=$1 AND ($2::uuid IS NULL OR o.customer_id=$2)",
      [id, owner],
    )
  ).rows[0];
export const list = async (
  db: Db,
  owner: string | null,
  limit: number,
  offset: number,
) =>
  (
    await db.query(
      view +
        " WHERE ($1::uuid IS NULL OR o.customer_id=$1) ORDER BY o.created_at DESC,o.id LIMIT $2 OFFSET $3",
      [owner, limit, offset],
    )
  ).rows;
export const record = (
  c: PoolClient,
  id: string,
  actor: string,
  previous: string | null,
  reason?: string,
) =>
  c.query(
    "INSERT INTO order_status_history(order_id,version,actor_id,previous_status,status,reason) SELECT id,version,$2,$3,status,$4 FROM orders WHERE id=$1",
    [id, actor, previous, reason],
  );
export const update = async (
  c: PoolClient,
  id: string,
  version: number,
  from: string,
  to: string,
) =>
  (
    await c.query(
      "UPDATE orders SET status=$4,version=version+1,updated_at=clock_timestamp() WHERE id=$1 AND version=$2 AND status=$3",
      [id, version, from, to],
    )
  ).rowCount;
export const history = async (db: Db, id: string) =>
  (
    await db.query(
      'SELECT version,actor_id "actorId",previous_status "previousStatus",status,reason,changed_at "changedAt" FROM order_status_history WHERE order_id=$1 ORDER BY version',
      [id],
    )
  ).rows;
