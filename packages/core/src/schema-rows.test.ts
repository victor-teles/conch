import { describe, expect, it } from "vitest";

import { rowsBySchema, schemaNames } from "./schema-rows";

const rows = [
  { name: "invoices", table_schema: "billing" },
  { name: "users", table_schema: "public" },
  { name: "plans", table_schema: "billing" },
];

describe("schema rows", () => {
  it("puts the current schema first and names each one once", () => {
    expect(schemaNames("public", rows)).toStrictEqual(["public", "billing"]);
  });

  it("keeps the current schema when it holds nothing", () => {
    expect(schemaNames("app", [])).toStrictEqual(["app"]);
  });

  it("returns the rows of one schema in their order", () => {
    const rowsOf = rowsBySchema(rows);
    expect(rowsOf("billing").map((row) => row.name)).toStrictEqual([
      "invoices",
      "plans",
    ]);
    expect(rowsOf("empty")).toStrictEqual([]);
  });
});
