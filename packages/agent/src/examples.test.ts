import { describe, expect, it } from "vitest";

import type { AskExample } from "./examples.ts";

import { MAX_EXAMPLE_SQL, pickExamples } from "./examples.ts";

const example = (title: string, sql: string): AskExample => ({ sql, title });

const SAVED = [
  example("Signups by week", "SELECT week, count(*) FROM users GROUP BY 1"),
  example(
    "Revenue by month",
    "SELECT month, sum(amount_cents) / 100.0 FROM orders WHERE status = 'paid'"
  ),
  example("Open tickets", "SELECT count(*) FROM tickets WHERE status = 1"),
  example("Refunds", "SELECT sum(amount_cents) FROM orders WHERE refunded"),
  example("Paid orders by region", "SELECT region, count(*) FROM orders"),
];

describe("pickExamples", () => {
  it("ranks titles above SQL mentions", () => {
    const picked = pickExamples(SAVED, "monthly revenue from orders");
    expect(picked.map((item) => item.title)).toStrictEqual([
      "Revenue by month",
      "Paid orders by region",
      "Refunds",
    ]);
  });

  it("keeps at most three", () => {
    expect(pickExamples(SAVED, "orders tickets users revenue")).toHaveLength(3);
  });

  it("leaves out examples that share no word with the question", () => {
    expect(pickExamples(SAVED, "warehouse stock levels")).toStrictEqual([]);
  });

  it("keeps ties in saved order", () => {
    const picked = pickExamples(
      [example("Alpha orders", "SELECT 1"), example("Beta orders", "SELECT 2")],
      "orders"
    );
    expect(picked.map((item) => item.title)).toStrictEqual([
      "Alpha orders",
      "Beta orders",
    ]);
  });

  it("clips long SQL and flattens the title", () => {
    const long = `SELECT ${"a, ".repeat(800)}b FROM orders`;
    const [picked] = pickExamples([example("Orders\nwide", long)], "orders");
    expect(picked?.title).toBe("Orders wide");
    expect(picked?.sql.endsWith("-- (clipped)")).toBeTruthy();
    expect(picked?.sql.length).toBeLessThanOrEqual(MAX_EXAMPLE_SQL + 14);
  });
});
