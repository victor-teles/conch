import type { AskExample } from "@conch/agent";
import type { SchemaInfo, TableItem } from "@conch/core";

interface TableComments {
  table?: string;
  columns?: Readonly<Record<string, string>>;
}

// SQLite has no COMMENT ON, so the eval adds the comments a team would have
// written in PostgreSQL or MySQL.
export const MESSY_COMMENTS: Readonly<Record<string, TableComments>> = {
  acct_tx: {
    columns: {
      amount_cents: "always positive; kind gives the direction",
      kind: "1 charge, 2 refund, 3 credit, 4 chargeback",
    },
    table: "account ledger",
  },
  invoice: {
    columns: { status: "0 draft, 1 open, 2 paid, 3 void, 4 uncollectible" },
  },
  orders_archive: {
    table: "frozen export from 2025-07-01; use tbl_ord_v2 instead",
  },
  support_ticket: {
    columns: { status: "1 open, 2 pending, 3 solved, 4 closed" },
  },
  tbl_ord_v2: {
    columns: { paid_at: "set when the order is paid; revenue is dated by it" },
    table: "all orders, old ones included",
  },
  usr: {
    columns: {
      is_internal: "1 = our own test users",
      status: "1 invited, 2 active, 3 suspended, 4 closed",
    },
    table: "people",
  },
};

export const MESSY_EXAMPLES: readonly AskExample[] = [
  {
    sql: `SELECT strftime('%Y-%W', u.created_at) AS week, COUNT(*) AS signups
FROM usr u
WHERE u.is_internal = 0
  AND u.deleted_at IS NULL
  AND u.created_at >= {{range.from}} AND u.created_at < {{range.to}}
GROUP BY week
ORDER BY week`,
    title: "Weekly signups",
  },
  {
    sql: `SELECT p.name AS plan, SUM(o.amount_cents) / 100.0 AS revenue
FROM tbl_ord_v2 o
JOIN acct a ON a.id = o.acct_id
JOIN plan p ON p.id = a.plan_id
WHERE o.status = 'paid'
  AND o.deleted_at IS NULL
  AND a.is_internal = 0
  AND o.paid_at >= {{range.from}} AND o.paid_at < {{range.to}}
GROUP BY p.name
ORDER BY revenue DESC`,
    title: "Revenue by plan",
  },
  {
    sql: `SELECT strftime('%Y-%m', created_at) AS month, SUM(amount_cents) / 100.0 AS charges
FROM acct_tx
WHERE kind = 1
GROUP BY month
ORDER BY month`,
    title: "Ledger charges by month",
  },
];

const commented = (table: TableItem): TableItem => {
  const comments = MESSY_COMMENTS[table.name];
  if (!comments) {
    return table;
  }
  return {
    ...table,
    columns: table.columns.map((column) => {
      const comment = comments.columns?.[column.name];
      return comment ? { ...column, comment } : column;
    }),
    ...(comments.table ? { comment: comments.table } : {}),
  };
};

export const withMessyComments = (schema: SchemaInfo): SchemaInfo => ({
  schemas: schema.schemas.map((item) => ({
    ...item,
    tables: item.tables.map(commented),
  })),
});
