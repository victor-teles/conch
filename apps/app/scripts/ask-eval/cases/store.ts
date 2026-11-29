import type { EvalSet } from "../eval-case.ts";

export const STORE_CASES: EvalSet = {
  cases: [
    {
      compare: "set",
      goldSql: "SELECT COUNT(*) FROM customers",
      id: "store-001",
      question: "How many customers do we have?",
      tags: ["count"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM orders WHERE created_at >= '2026-05-01' AND created_at < '2026-06-01'",
      id: "store-002",
      note: "Relative month: today is 2026-06-30, so last month is May 2026.",
      question: "How many orders were placed last month?",
      tags: ["count", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(total) FROM orders WHERE status = 'paid' AND created_at >= '2026-05-01' AND created_at < '2026-06-01'",
      id: "store-003",
      question: "What was the revenue from paid orders last month?",
      tags: ["money", "time"],
    },
    {
      compare: "set",
      goldSql: "SELECT plan, COUNT(*) FROM customers GROUP BY plan",
      id: "store-004",
      question: "How many customers are on each plan?",
      tags: ["aggregate"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT country, COUNT(*) AS customers FROM customers GROUP BY country ORDER BY customers DESC, country LIMIT 3",
      id: "store-005",
      question:
        "Which 3 countries have the most customers? Show the customer count.",
      tags: ["aggregate", "ranking"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT p.name, SUM(oi.quantity) AS units FROM order_items oi JOIN products p ON p.id = oi.product_id GROUP BY p.id, p.name ORDER BY units DESC, p.name LIMIT 5",
      id: "store-006",
      question:
        "What are the top 5 products by units in all order items, whatever the order status? Show the units.",
      tags: ["join", "ranking"],
    },
    {
      compare: "set",
      goldSql: "SELECT DISTINCT category FROM products",
      id: "store-007",
      question: "List the product categories.",
      tags: [],
    },
    {
      compare: "set",
      goldSql: "SELECT AVG(total) FROM orders WHERE status = 'paid'",
      id: "store-008",
      question: "What is the average total of a paid order?",
      tags: ["money"],
    },
    {
      compare: "set",
      goldSql: "SELECT status, COUNT(*) FROM orders GROUP BY status",
      id: "store-009",
      question: "How many orders are in each status?",
      tags: ["aggregate"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT strftime('%Y-%m', created_at) AS month, SUM(total) FROM orders WHERE status = 'paid' AND created_at >= '2026-01-01' AND created_at < '2027-01-01' GROUP BY month ORDER BY month",
      id: "store-010",
      question:
        "Show paid revenue by month for 2026, with the month as YYYY-MM.",
      tags: ["money", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT c.name, SUM(o.total) AS spent FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = 'paid' GROUP BY c.id, c.name ORDER BY spent DESC LIMIT 1",
      id: "store-011",
      note: "Customer names repeat, so grouping by name instead of id gives a wrong total.",
      question:
        "Which customer has spent the most on paid orders? Show their name and the amount.",
      tags: ["join", "money", "ranking"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM orders WHERE status = 'refunded' AND created_at >= '2026-01-01' AND created_at < '2027-01-01'",
      id: "store-012",
      question: "How many orders placed in 2026 were refunded?",
      tags: ["count", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT p.category, SUM(oi.quantity * oi.unit_price) FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id WHERE o.status = 'paid' GROUP BY p.category",
      id: "store-013",
      question:
        "How much revenue did each product category bring in from paid orders, based on the order items?",
      tags: ["join", "money", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND o.created_at >= '2026-06-01')",
      id: "store-014",
      question: "How many customers have not placed an order this month?",
      tags: ["subquery", "count"],
    },
    {
      compare: "set",
      goldSql: "SELECT name, price FROM products ORDER BY price DESC LIMIT 1",
      id: "store-015",
      question: "What is our most expensive product, and its price?",
      tags: ["ranking"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM orders o JOIN customers c ON c.id = o.customer_id WHERE c.country = 'BR'",
      id: "store-016",
      question: "How many orders have customers in Brazil placed?",
      tags: ["join", "count"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT AVG(line_count) FROM (SELECT COUNT(*) AS line_count FROM order_items GROUP BY order_id)",
      id: "store-017",
      question: "On average, how many order item rows does an order have?",
      tags: ["subquery", "aggregate"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) FROM customers WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01' GROUP BY month ORDER BY month",
      id: "store-018",
      question:
        "How many customers signed up each month this year? Show the month as YYYY-MM.",
      tags: ["time", "aggregate"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT date(created_at) AS day, SUM(total) FROM orders WHERE status = 'paid' AND created_at >= '2026-06-01' AND created_at < '2026-07-01' GROUP BY day ORDER BY day",
      id: "store-019",
      question:
        "Show paid revenue per day this month, with the day as YYYY-MM-DD.",
      tags: ["money", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM orders WHERE created_at >= '2026-06-29' AND created_at < '2026-06-30'",
      id: "store-020",
      question: "How many orders were placed yesterday?",
      tags: ["count", "time"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT c.country, SUM(o.total) AS revenue FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = 'paid' GROUP BY c.country ORDER BY revenue DESC, c.country LIMIT 3",
      id: "store-021",
      question:
        "Which 3 countries brought in the most paid revenue? Show the revenue.",
      tags: ["join", "money", "ranking"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(DISTINCT customer_id) FROM orders WHERE created_at >= '2026-05-01' AND created_at < '2026-06-01'",
      id: "store-022",
      question: "How many different customers ordered in May 2026?",
      tags: ["count", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT c.name, COUNT(*) FROM orders o JOIN customers c ON c.id = o.customer_id WHERE c.plan = 'team' GROUP BY c.id, c.name HAVING COUNT(*) > 15",
      id: "store-023",
      question:
        "Which customers on the team plan have placed more than 15 orders? Show their names and order counts.",
      tags: ["join", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id WHERE p.name = 'Ceramic Mug' AND o.status = 'paid'",
      id: "store-024",
      question: "How many Ceramic Mugs have we sold in paid orders?",
      tags: ["join"],
    },
    {
      compare: "set",
      goldSql: "SELECT MAX(total) FROM orders",
      id: "store-025",
      question: "What is the largest single order total?",
      tags: ["money"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT SUM(total) FROM orders WHERE status = 'paid' AND created_at >= '2026-01-01' AND created_at < '2026-04-01'",
      id: "store-026",
      question: "What was paid revenue in the first quarter of 2026?",
      tags: ["money", "time"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT c.plan, AVG(o.total) FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = 'paid' GROUP BY c.plan",
      id: "store-027",
      question: "What is the average paid order total for each customer plan?",
      tags: ["join", "money", "aggregate"],
    },
    {
      compare: "set",
      goldSql:
        "SELECT p.name FROM products p WHERE p.category = 'Coffee' ORDER BY p.price",
      id: "store-028",
      question: "List the names of our coffee products.",
      tags: [],
    },
    {
      compare: "set",
      goldSql:
        "SELECT COUNT(*) FROM orders WHERE status = 'failed' AND created_at >= '2026-06-01' AND created_at < '2026-07-01'",
      id: "store-029",
      question: "How many orders failed this month?",
      tags: ["count", "time"],
    },
    {
      compare: "ordered",
      goldSql:
        "SELECT c.name, c.email, SUM(o.total) AS spent FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = 'paid' AND o.created_at >= '2026-01-01' AND o.created_at < '2027-01-01' GROUP BY c.id, c.name, c.email ORDER BY spent DESC, c.id LIMIT 5",
      id: "store-030",
      question:
        "Who were the top 5 customers by paid spend in 2026? Show name, email and amount, highest first.",
      tags: ["join", "money", "ranking", "time"],
    },
  ],
  database: "store",
};
