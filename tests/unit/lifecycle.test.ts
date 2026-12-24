import { test, expect } from "vitest";
import { canTransition } from "../../src/modules/orders/lifecycle.js";
const path = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];
test("every lifecycle edge for both roles", () => {
  for (const [index, from] of path.entries())
    for (const to of path)
      for (const admin of [true, false]) {
        const allowed =
          to === "CANCELLED"
            ? index < (admin ? 3 : 2)
            : admin && index < 4 && path[index + 1] === to;
        expect(canTransition(from, to, admin), from + " to " + to).toBe(
          allowed,
        );
      }
});
