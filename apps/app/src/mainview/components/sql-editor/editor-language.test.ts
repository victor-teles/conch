import type { Relation } from "@conch/core/client";

import { describe, expect, it } from "vitest";

import { completionSchema, statementColumns } from "./editor-language";

const relation = (
  name: string,
  columns: string[],
  overrides: Partial<Pick<Relation, "schema" | "type">> = {}
): Relation => ({
  schema: "public",
  table: {
    columns: columns.map((column) => ({
      dataType: "text",
      defaultValue: null,
      isNullable: true,
      isPrimaryKey: false,
      name: column,
    })),
    foreignKeys: [],
    indexes: [],
    name,
    rowEstimate: null,
  },
  type: "table",
  ...overrides,
});

const RELATIONS = [
  relation("orders", ["id", "total"]),
  relation("customers", ["id", "Full Name"]),
  relation("active", ["id"], { type: "view" }),
  relation("invoices", ["due_at"], { schema: "billing" }),
];

const labels = (statement: string) =>
  statementColumns(RELATIONS, statement, "postgresql").map(
    ({ label }) => label
  );

describe("completion schema", () => {
  it("groups tables and views by schema", () => {
    const schema = completionSchema(RELATIONS);
    expect(schema).toMatchObject({
      billing: { invoices: { self: { detail: "table" } } },
      public: {
        active: { self: { detail: "view" } },
        orders: { children: [{ label: "id" }, { label: "total" }] },
      },
    });
  });
});

describe("statement columns", () => {
  it("offers the columns of the tables a statement names, once each", () => {
    expect(labels("SELECT  FROM Orders JOIN customers")).toStrictEqual([
      "id",
      "total",
      "Full Name",
    ]);
  });

  it("offers nothing before a table is named", () => {
    expect(labels("SELECT ")).toStrictEqual([]);
  });

  it.each([
    ["postgresql", '"Full Name"'],
    ["mysql", "`Full Name`"],
    ["tsql", "[Full Name]"],
    ["sqlite", "Full Name"],
  ] as const)("quotes a name for %s", (dialect, applied) => {
    expect(
      statementColumns(RELATIONS, "FROM customers", dialect).at(-1)?.apply
    ).toBe(applied);
  });
});
