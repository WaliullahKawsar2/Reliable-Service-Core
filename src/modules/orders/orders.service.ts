import type { Pool, PoolClient } from "pg";
import type { Actor } from "../../middlewares/authenticate.js";
import { Problem } from "../../middlewares/errors.js";
import { transaction } from "../../plugins/database.js";
import { canTransition } from "./lifecycle.js";
import * as repo from "./orders.repository.js";
import type { Create } from "./orders.schemas.js";
const scope = (actor: Actor) => (actor.role === "ADMIN" ? null : actor.id);
const stale = () =>
  new Problem(409, "VERSION_CONFLICT", "Reload the order before updating");
export async function get(db: Pool | PoolClient, actor: Actor, id: string) {
  const order = await repo.get(db, id, scope(actor));
  if (!order) throw new Problem(404, "ORDER_NOT_FOUND", "Order not found");
  return order;
}
export function create(db: Pool, actor: Actor, key: string, input: Create) {
  const admin = actor.role === "ADMIN";
  if (!admin && input.customerId)
    throw new Problem(
      403,
      "FORBIDDEN",
      "Only administrators can specify an owner",
    );
  if (admin && !input.customerId)
    throw new Problem(422, "MISSING_OWNER", "Provide a customerId");
  const owner = input.customerId ?? actor.id;
  const quantities = new Map(input.items.map((i) => [i.productId, i.quantity]));
  if (quantities.size !== input.items.length)
    throw new Problem(422, "DUPLICATE_PRODUCT", "Each product must be unique");
  return transaction(db, async (c) => {
    if (admin && !(await repo.customerExists(c, owner)))
      throw new Problem(404, "CUSTOMER_NOT_FOUND", "Customer not found");
    const id = await repo.insert(c, owner, actor.id, key);
    if (!id) {
      // A separate statement sees a concurrent winner under READ COMMITTED.
      const order = await repo.byKey(c, owner, key);
      const items: Create["items"] = order.items;
      if (
        items.length !== quantities.size ||
        items.some((i) => quantities.get(i.productId) !== i.quantity)
      )
        throw new Problem(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Key already used for different items",
        );
      return { created: false, order };
    }
    await repo.saveItems(c, id, input.items);
    await repo.record(c, id, actor.id, null);
    return { created: true, order: await get(c, actor, id) };
  });
}
export function transition(
  db: Pool,
  actor: Actor,
  id: string,
  version: number,
  to: string,
  reason?: string,
) {
  return transaction(db, async (c) => {
    const order = await get(c, actor, id);
    if (order.version !== version) throw stale();
    if (!canTransition(order.status, to, actor.role === "ADMIN"))
      throw new Problem(409, "INVALID_TRANSITION", "Status change not allowed");
    if (!(await repo.update(c, id, version, order.status, to))) throw stale();
    await repo.record(c, id, actor.id, order.status, reason?.trim());
    return get(c, actor, id);
  });
}
export const list = (db: Pool, actor: Actor, limit: number, offset: number) =>
  repo.list(db, scope(actor), limit, offset);
export async function history(db: Pool, id: string) {
  const events = await repo.history(db, id);
  if (!events.length)
    throw new Problem(404, "ORDER_NOT_FOUND", "Order not found");
  return events;
}
