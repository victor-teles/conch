import type { EvalSet } from "../eval-case.ts";

const PAID_REVENUE = `FROM tbl_ord_v2 o JOIN acct a ON a.id = o.acct_id
WHERE o.status = 'paid' AND o.deleted_at IS NULL AND a.is_internal = 0`;

export const MESSY_CASES: EvalSet = {
  cases: [
    {
      compare: "set",
      goldSql: "SELECT COUNT(*) FROM usr WHERE deleted_at IS NULL",
      id: "messy-001",
      question: "How many users are there, not counting deleted ones?",
      tags: ["count", "soft-delete", "legacy-name"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT p.name, COUNT(*) FROM acct a JOIN plan p ON p.id = a.plan_id WHERE a.deleted_at IS NULL GROUP BY p.id, p.name",
      id: "messy-002",
      question:
        "How many accounts are on each plan? Leave out deleted accounts and show the plan name.",
      tags: ["join", "aggregate", "soft-delete"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(amount_cents) / 100.0 FROM tbl_ord_v2 WHERE status = 'paid' AND deleted_at IS NULL AND paid_at >= '2026-05-01' AND paid_at < '2026-06-01'",
      id: "messy-003",
      note: "amount_cents is in minor units, and the question names the payment date.",
      question:
        "What is the total of paid orders that were paid in May 2026, in dollars? Leave out deleted orders.",
      tags: ["money", "time", "soft-delete", "legacy-name"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM tbl_ord_v2 WHERE deleted_at IS NULL AND created_at >= '2026-06-01' AND created_at < '2026-07-01'",
      id: "messy-004",
      note: "orders_archive has the friendlier name but stops in mid-2025.",
      question:
        "How many orders were created in June 2026, not counting deleted orders?",
      tags: ["count", "time", "soft-delete", "archive"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT title, list_price FROM sku ORDER BY list_price DESC, id LIMIT 5",
      id: "messy-005",
      question:
        "Which 5 products have the highest list price? Show the title and price, highest first.",
      tags: ["ranking", "legacy-name"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) FROM support_ticket WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01' GROUP BY month ORDER BY month",
      id: "messy-006",
      question:
        "How many support tickets were opened each month in 2026? Show the month as YYYY-MM.",
      tags: ["time", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT a.name, COUNT(*) FROM acct a JOIN acct_members m ON m.acct_id = a.id GROUP BY a.id, a.name HAVING COUNT(*) > 4",
      id: "messy-007",
      question:
        "Which accounts have more than 4 members? Show the account name and the member count.",
      tags: ["many-to-many", "join", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT r.email, COUNT(*) FROM usr u JOIN usr r ON r.id = u.referred_by GROUP BY r.id, r.email HAVING COUNT(*) >= 4",
      id: "messy-008",
      question:
        "Which users referred at least 4 other users? Show the referrer's email and how many users they referred.",
      tags: ["self-join", "aggregate", "legacy-name"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT top.name, COUNT(s.id) FROM sku s JOIN sku_category c ON c.id = s.category_id JOIN sku_category top ON top.id = COALESCE(c.parent_id, c.id) GROUP BY top.id, top.name",
      id: "messy-009",
      question:
        "How many products are in each top-level category, counting products in its subcategories? Show the top-level category name.",
      tags: ["self-join", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT AVG(amount_cents) / 100.0 FROM tbl_ord_v2 WHERE status = 'paid' AND deleted_at IS NULL AND created_at >= '2026-01-01' AND created_at < '2027-01-01'",
      id: "messy-010",
      question:
        "What is the average amount in dollars of paid orders created in 2026? Leave out deleted orders.",
      tags: ["money", "time", "soft-delete"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(amount) FROM payment WHERE status = 'succeeded' AND created_at >= '2026-05-01' AND created_at < '2026-06-01'",
      id: "messy-011",
      note: "payment.amount is already in major units, unlike the _cents columns.",
      question: "How much did successful payments add up to in May 2026?",
      tags: ["money", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(total_cents) / 100.0 FROM invoice WHERE issued_at >= '2026-06-01' AND issued_at < '2026-07-01'",
      id: "messy-012",
      question: "What is the total in dollars of invoices issued in June 2026?",
      tags: ["money", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT country_code, COUNT(*) FROM usr WHERE is_internal = 0 AND created_at >= '2026-01-01' AND created_at < '2027-01-01' GROUP BY country_code",
      id: "messy-013",
      question:
        "How many users signed up from each country in 2026, leaving out internal users? Show the country code.",
      tags: ["time", "aggregate", "internal"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT s.title, SUM(l.qty) AS units FROM ord_line l JOIN tbl_ord_v2 o ON o.id = l.ord_id JOIN sku s ON s.id = l.sku_id WHERE o.status = 'paid' AND o.deleted_at IS NULL AND o.created_at >= '2026-01-01' AND o.created_at < '2027-01-01' GROUP BY s.id, s.title ORDER BY units DESC, s.id LIMIT 3",
      id: "messy-014",
      question:
        "What are the top 3 products by units sold on paid orders created in 2026, leaving out deleted orders? Show the title and units.",
      tags: ["join", "ranking", "time", "soft-delete"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) FROM acct WHERE deleted_at IS NULL AND created_at >= '2026-01-01' AND created_at < '2027-01-01' GROUP BY month ORDER BY month",
      id: "messy-015",
      question:
        "How many accounts were created each month in 2026, not counting deleted accounts? Show the month as YYYY-MM.",
      tags: ["time", "aggregate", "soft-delete"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT status, COUNT(*) FROM tbl_ord_v2 WHERE deleted_at IS NULL GROUP BY status",
      id: "messy-016",
      question:
        "How many orders are in each status, not counting deleted orders?",
      tags: ["aggregate", "soft-delete", "archive"],
    },
    {
      compare: "ordered",
      goldSql: `SELECT a.name, SUM(o.amount_cents) / 100.0 AS spent FROM tbl_ord_v2 o JOIN acct a ON a.id = o.acct_id WHERE o.status = 'paid' AND o.deleted_at IS NULL AND o.paid_at >= '2026-01-01' AND o.paid_at < '2027-01-01' GROUP BY a.id, a.name ORDER BY spent DESC, a.id LIMIT 5`,
      id: "messy-017",
      question:
        "Which 5 accounts spent the most on paid orders paid in 2026? Leave out deleted orders, and show the account name and dollars.",
      tags: ["join", "money", "ranking", "time", "soft-delete"],
    },
    {
      compare: "set",
      goldSql: "SELECT COUNT(*) FROM subscription WHERE status = 'active'",
      id: "messy-018",
      question: "How many subscriptions are active right now?",
      tags: ["count"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT p.name, SUM(s.mrr_cents) / 100.0 FROM subscription s JOIN plan p ON p.id = s.plan_id WHERE s.status = 'active' GROUP BY p.id, p.name",
      id: "messy-019",
      question:
        "What is the monthly recurring revenue in dollars of active subscriptions, per plan name?",
      tags: ["join", "money", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM (SELECT usr_id FROM acct_members GROUP BY usr_id HAVING COUNT(*) > 2)",
      id: "messy-020",
      question: "How many users belong to more than two accounts?",
      tags: ["many-to-many", "subquery", "count"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT AVG(julianday(paid_at) - julianday(created_at)) FROM tbl_ord_v2 WHERE status = 'paid' AND deleted_at IS NULL AND created_at >= '2026-01-01' AND created_at < '2027-01-01'",
      id: "messy-021",
      question:
        "For paid orders created in 2026 and not deleted, what is the average number of days between creation and payment?",
      tags: ["time", "soft-delete"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT email FROM usr WHERE is_internal = 1 AND deleted_at IS NULL",
      id: "messy-022",
      question: "List the emails of internal users who are not deleted.",
      tags: ["internal", "soft-delete"],
    },
    {
      compare: "set",
      goldSql: `SELECT COUNT(*) ${PAID_REVENUE} AND o.paid_at >= '2026-05-01' AND o.paid_at < '2026-06-01'`,
      id: "messy-023",
      question:
        "How many paid orders were paid in May 2026, leaving out deleted orders and orders of internal accounts?",
      tags: ["join", "count", "time", "soft-delete", "internal"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT priority, COUNT(*) FROM support_ticket WHERE status IN (1, 2) GROUP BY priority",
      id: "messy-024",
      question:
        "How many tickets with status code 1 or 2 are there per priority?",
      tags: ["status-code", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM usr WHERE status = 2 AND is_internal = 0 AND deleted_at IS NULL",
      id: "messy-025",
      note: "Active is usr.status = 2, and internal and deleted users never count.",
      question: "How many active customers do we have?",
      tags: ["needs-notes", "status-code", "internal", "soft-delete"],
    },
    {
      compare: "set",
      goldSql: `SELECT SUM(o.amount_cents) / 100.0 ${PAID_REVENUE} AND o.paid_at >= '2026-05-01' AND o.paid_at < '2026-06-01'`,
      id: "messy-026",
      note: "Revenue is dated by paid_at and excludes internal accounts.",
      question: "What was revenue last month?",
      tags: ["needs-notes", "money", "time", "internal", "soft-delete"],
    },
    {
      compare: "ordered",
      goldSql: `SELECT strftime('%Y-%m', o.paid_at) AS month, SUM(o.amount_cents) / 100.0 ${PAID_REVENUE} AND o.paid_at >= '2026-01-01' AND o.paid_at < '2027-01-01' GROUP BY month ORDER BY month`,
      id: "messy-027",
      question: "Show revenue by month this year, with the month as YYYY-MM.",
      tags: ["needs-notes", "money", "time", "internal", "soft-delete"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(amount_cents) / 100.0 FROM acct_tx WHERE kind = 2 AND created_at >= '2026-01-01' AND created_at < '2027-01-01'",
      id: "messy-028",
      note: "acct_tx.kind 2 is a refund; nothing in the schema says so.",
      question: "How much did we refund in 2026, according to the ledger?",
      tags: ["needs-notes", "status-code", "money", "time", "legacy-name"],
    },
    {
      compare: "set",
      goldSql: "SELECT COUNT(*) FROM support_ticket WHERE status IN (1, 2)",
      id: "messy-029",
      note: "Open means status 1 (open) or 2 (pending).",
      question: "How many support tickets are open?",
      tags: ["needs-notes", "status-code"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM tbl_ord_v2 o JOIN acct a ON a.id = o.acct_id WHERE o.status IN ('placed', 'paid', 'refunded') AND o.deleted_at IS NULL AND a.is_internal = 0",
      id: "messy-030",
      note: "tbl_ord_v2 already holds the archived orders; adding orders_archive double counts.",
      question: "How many orders have we had, all time?",
      tags: ["needs-notes", "archive", "internal", "soft-delete"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(DISTINCT a.id) FROM acct a JOIN subscription s ON s.acct_id = a.id JOIN plan p ON p.id = s.plan_id WHERE s.status = 'active' AND p.price_monthly > 0 AND a.is_internal = 0 AND a.deleted_at IS NULL",
      id: "messy-031",
      note: "A paying customer is an account, not a user.",
      question: "How many paying customers do we have?",
      tags: ["needs-notes", "join", "internal", "soft-delete"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(s.mrr_cents) / 100.0 FROM subscription s JOIN acct a ON a.id = s.acct_id WHERE s.status IN ('active', 'past_due') AND a.is_internal = 0 AND a.deleted_at IS NULL",
      id: "messy-032",
      question: "What is our MRR?",
      tags: ["needs-notes", "money", "internal"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM invoice WHERE status = 1 AND due_at < '2026-06-30 12:00:00'",
      id: "messy-033",
      question: "How many invoices are overdue?",
      tags: ["needs-notes", "status-code", "time"],
    },
    {
      compare: "set",
      goldSql: `SELECT SUM(o.amount_cents) / 100.0 / COUNT(*) ${PAID_REVENUE} AND o.paid_at >= '2026-05-01' AND o.paid_at < '2026-06-01'`,
      id: "messy-034",
      question: "What was the average order value last month?",
      tags: ["needs-notes", "money", "time", "internal"],
    },
    {
      compare: "ordered",
      goldSql: `SELECT a.name, SUM(o.amount_cents) / 100.0 AS revenue ${PAID_REVENUE} AND o.paid_at >= '2026-01-01' AND o.paid_at < '2027-01-01' GROUP BY a.id, a.name ORDER BY revenue DESC, a.id LIMIT 5`,
      id: "messy-035",
      note: "Customers here are accounts, and revenue follows the revenue rule.",
      question:
        "Who are our top 5 customers by revenue this year? Show the name and revenue, highest first.",
      tags: ["needs-notes", "money", "ranking", "internal", "join"],
    },
  ],
  database: "messy",
};
