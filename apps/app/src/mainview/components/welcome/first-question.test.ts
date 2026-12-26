import { SAMPLE_QUESTIONS } from "@conch/rpc";
import { describe, expect, it } from "vitest";

import type { ColumnDetail, SchemaInfo, TableItem } from "@/lib/ipc";

import {
  firstCommands,
  firstQuestions,
  humanizeTableName,
  ROW_COUNT_QUESTION,
} from "./first-question";

const column = (name: string): ColumnDetail => ({
  dataType: "text",
  defaultValue: null,
  isNullable: true,
  isPrimaryKey: name === "id",
  name,
});

const table = (
  name: string,
  rowEstimate: number | null,
  columns: string[]
): TableItem => ({
  columns: columns.map(column),
  foreignKeys: [],
  indexes: [],
  name,
  rowEstimate,
});

const schemaOf = (...tables: TableItem[]): SchemaInfo => ({
  schemas: [{ name: "public", tables, views: [] }],
});

describe("firstQuestions", () => {
  it("uses a fixed set for the sample database", () => {
    expect(firstQuestions("sample-store", null)).toStrictEqual([
      ...SAMPLE_QUESTIONS,
    ]);
  });

  it("asks about growth on the largest table with a timestamp", () => {
    const schema = schemaOf(
      table("users", 900, ["id", "createdAt"]),
      table("order_items", 5000, ["id", "created_at"])
    );
    expect(firstQuestions("db", schema)[0]).toBe(
      "New order items per week over the last 3 months"
    );
  });

  it("groups a table with a status column by status", () => {
    const schema = schemaOf(table("orders", 10, ["id", "status"]));
    expect(firstQuestions("db", schema)).toStrictEqual([
      "Orders by status",
      ROW_COUNT_QUESTION,
    ]);
  });

  it("skips tables that look internal", () => {
    const schema = schemaOf(
      table("schema_migrations", 99_999, ["version", "inserted_at"]),
      table("_prisma_migrations", 99_999, ["id", "created_at"]),
      table("knex_migrations", 99_999, ["id", "date"]),
      table("django_session", 99_999, ["id", "status"]),
      table("__drizzle", 99_999, ["id", "created_at"]),
      table("invoices", 3, ["id", "created_at", "payment_status"])
    );
    expect(firstQuestions("db", schema)).toStrictEqual([
      "New invoices per week over the last 3 months",
      "Invoices by status",
      ROW_COUNT_QUESTION,
    ]);
  });

  it("falls back to row counts for an empty or missing schema", () => {
    expect(firstQuestions("db", schemaOf())).toStrictEqual([
      ROW_COUNT_QUESTION,
    ]);
    expect(firstQuestions("db", null)).toStrictEqual([ROW_COUNT_QUESTION]);
  });
});

describe("humanizeTableName", () => {
  it.each([
    ["order_items", "order items"],
    ["OrderItems", "order items"],
    ["user-events", "user events"],
    ["Customers", "customers"],
  ])("%s → %s", (name, expected) => {
    expect(humanizeTableName(name)).toBe(expected);
  });
});

describe("firstCommands", () => {
  const schema = schemaOf(
    table("events", 10, ["id"]),
    table("Odd Name", 999, ["id"]),
    table("orders", 500, ["id"])
  );

  it("offers raw SQL and browsing on the largest plainly named table", () => {
    expect(firstCommands(schema, { sql: true })).toStrictEqual([
      "> SELECT * FROM orders LIMIT 20",
      "#orders",
    ]);
  });

  it("only browses when the engine has no SQL", () => {
    expect(firstCommands(schema, { sql: false })).toStrictEqual(["#orders"]);
  });

  it("offers nothing without tables", () => {
    expect(firstCommands(null, { sql: true })).toStrictEqual([]);
  });
});
