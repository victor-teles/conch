import type { SqlRunInput } from "@conch/agent";
import type { CardSpec, SampleQuestion } from "@conch/rpc";

import { CARD_SPEC_VERSION } from "@conch/rpc";

type AnswerSpec = Pick<CardSpec, "formats" | "title" | "view">;

const PREPARED_NOTE =
  "A prepared example. Add an AI provider to ask your own questions.";

const ANSWERS: Record<SampleQuestion, { sql: string; spec: AnswerSpec }> = {
  "Orders by status": {
    spec: {
      formats: { orders: { kind: "integer" } },
      title: "Orders by status",
      view: { kind: "pie", label: "status", value: "orders" },
    },
    sql: `SELECT status, COUNT(*) AS orders
FROM orders
GROUP BY status
ORDER BY orders DESC`,
  },
  "Revenue by month over the last 12 months": {
    spec: {
      formats: {
        month: { kind: "month" },
        revenue: { currency: "USD", kind: "currency" },
      },
      title: "Revenue by month",
      view: {
        kind: "chart",
        mark: "line",
        stacked: false,
        x: "month",
        y: ["revenue"],
      },
    },
    sql: `SELECT strftime('%Y-%m-01', created_at) AS month, ROUND(SUM(total), 2) AS revenue
FROM orders
WHERE status = 'paid'
  AND created_at >= date('now', 'start of month', '-11 months')
GROUP BY 1
ORDER BY 1`,
  },
  "Top 10 customers by total spent": {
    spec: {
      formats: { total_spent: { currency: "USD", kind: "currency" } },
      title: "Top 10 customers by total spent",
      view: {
        kind: "chart",
        mark: "bar",
        stacked: false,
        x: "customer",
        y: ["total_spent"],
      },
    },
    sql: `SELECT c.name AS customer, ROUND(SUM(o.total), 2) AS total_spent
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.status = 'paid'
GROUP BY c.id, c.name
ORDER BY total_spent DESC
LIMIT 10`,
  },
};

export const sampleAnswer = (question: SampleQuestion): SqlRunInput => {
  const { spec, sql } = ANSWERS[question];
  return {
    spec: { ...spec, subtitle: PREPARED_NOTE, version: CARD_SPEC_VERSION },
    sql,
  };
};
