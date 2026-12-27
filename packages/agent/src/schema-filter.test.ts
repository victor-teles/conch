import type { SchemaInfo, TableItem } from "@conch/core";

import { describe, expect, it } from "vitest";

import { selectRelevantSchema } from "./schema-filter.ts";
import { column, foreignKey, largeSchema, table } from "./test-fixtures.ts";

const names = (schema: SchemaInfo): string[] =>
  schema.schemas.flatMap((item) => item.tables.map((t: TableItem) => t.name));

describe("selectRelevantSchema", () => {
  it("leaves schemas at or under 150 tables untouched", () => {
    const schema = largeSchema(150);
    const result = selectRelevantSchema(schema, "revenue by region");
    expect(result.schema).toBe(schema);
    expect(result.omittedTables).toBe(0);
  });

  it("keeps the most relevant tables of a 300-table schema plus their foreign-key neighbors", () => {
    const result = selectRelevantSchema(
      largeSchema(300),
      "Monthly revenue by region"
    );
    const kept = names(result.schema);

    expect(kept).toStrictEqual(
      expect.arrayContaining(["revenue_events", "regions", "accounts"])
    );
    expect(kept.length).toBeLessThanOrEqual(80);
    expect(kept.length).toBeGreaterThanOrEqual(40);
    expect(result.omittedTables).toBe(303 - kept.length);
  });

  it("follows a foreign key into another schema", () => {
    const { schemas } = largeSchema(300);
    const invoices = table("invoices", [
      foreignKey("entry_id", "books.zz_ledger"),
    ]);
    const { schema } = selectRelevantSchema(
      {
        schemas: [
          ...schemas,
          { name: "books", tables: [table("zz_ledger")], views: [] },
          { name: "billing", tables: [invoices], views: [] },
        ],
      },
      "invoices"
    );
    expect(names(schema)).toStrictEqual(
      expect.arrayContaining(["invoices", "zz_ledger"])
    );
  });

  it("prefers the current schema among equal matches", () => {
    const tenant = (name: string, rows: number) => ({
      name,
      tables: [table("orders", [], rows)],
      views: [],
    });
    const { schema } = selectRelevantSchema(
      {
        schemas: [
          tenant("public", 1),
          ...Array.from({ length: 200 }, (_, index) =>
            tenant(`t${index}`, 1000)
          ),
        ],
      },
      "orders"
    );
    expect(schema.schemas[0]?.tables).toHaveLength(1);
  });

  it("fills the remaining slots with the largest tables when nothing matches", () => {
    const schema = largeSchema(200, [table("zz_huge", [], 10_000_000)]);
    const kept = names(selectRelevantSchema(schema, "?").schema);
    expect(kept).toContain("zz_huge");
    expect(kept).toHaveLength(40);
  });

  it("scores comments like column names", () => {
    const invoices = {
      ...table("inv_x9", [], null, [
        column("id"),
        { ...column("amt"), comment: "billed revenue in cents" },
      ]),
    };
    const kept = names(
      selectRelevantSchema(largeSchema(200, [invoices]), "billed revenue")
        .schema
    );
    expect(kept).toContain("inv_x9");
  });

  it("boosts tables the owner's notes name", () => {
    const schema = largeSchema(200, [table("tbl_ord_v2")]);
    const question = "how many?";
    expect(names(selectRelevantSchema(schema, question).schema)).not.toContain(
      "tbl_ord_v2"
    );
    const kept = names(
      selectRelevantSchema(schema, question, {
        notes: "tbl_ord_v2 is the source of truth for orders.",
      }).schema
    );
    expect(kept).toContain("tbl_ord_v2");
  });

  it("always keeps the tables a chosen example uses", () => {
    const schema = largeSchema(200, [table("zz_ledger")]);
    const kept = names(
      selectRelevantSchema(schema, "revenue by region", {
        exampleSql: ["SELECT sum(amount) FROM public.zz_ledger"],
      }).schema
    );
    expect(kept).toContain("zz_ledger");
    expect(kept).toContain("revenue_events");
  });
});
