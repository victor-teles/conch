import type { ColumnDetail, SchemaInfo } from "@conch/core";

import { describe, expect, it } from "vitest";

import { createRelevance } from "./schema-filter.ts";
import { column, foreignKey, table } from "./test-fixtures.ts";
import {
  categoryCandidates,
  isCategoryColumn,
  MAX_VALUE_HINT_COLUMNS,
  valueHintKey,
} from "./value-candidates.ts";

const schemaOf = (...tables: SchemaInfo["schemas"][number]["tables"]) => ({
  schemas: [{ name: "public", tables, views: [] }],
});

const named = (name: string, dataType: string): ColumnDetail =>
  column(name, dataType);

describe("isCategoryColumn", () => {
  it.each([
    ["status", "text"],
    ["order_status", "character varying"],
    ["orderStatus", "varchar"],
    ["plan", "LowCardinality(String)"],
    ["kind", "integer"],
    ["priority", "smallint"],
    ["tier", "UInt8"],
    ["country_code", "TEXT"],
    ["mood", "enum('happy','sad')"],
    ["mood", "Enum8('a' = 1, 'b' = 2)"],
  ])("accepts %s (%s)", (name, dataType) => {
    expect(isCategoryColumn(named(name, dataType))).toBeTruthy();
  });

  it.each([
    ["description", "text"],
    ["statuses", "text"],
    ["status", "bigint"],
    ["status", "jsonb"],
    ["created_at", "timestamp"],
    ["state_changed_at", "timestamp"],
    ["subtype_notes", "text"],
  ])("rejects %s (%s)", (name, dataType) => {
    expect(isCategoryColumn(named(name, dataType))).toBeFalsy();
  });
});

describe("categoryCandidates", () => {
  it("ignores the table name and skips keys", () => {
    const schema = schemaOf(
      table("statuses_log", [foreignKey("status", "statuses")], null, [
        column("id", "integer"),
        column("status", "integer"),
        column("note", "text"),
      ]),
      table("orders", [], null, [
        column("id", "integer"),
        column("status", "text"),
        column("description", "text"),
      ])
    );
    expect(categoryCandidates(schema, createRelevance(""))).toStrictEqual([
      { column: "status", schema: "public", table: "orders" },
    ]);
  });

  it("orders columns by the relevance of their table", () => {
    const schema = schemaOf(
      table("users", [], null, [column("id"), column("role")]),
      table("invoices", [], null, [column("id"), column("status")])
    );
    const refs = categoryCandidates(
      schema,
      createRelevance("open invoices by status")
    );
    expect(refs.map(valueHintKey)).toStrictEqual([
      "public.invoices.status",
      "public.users.role",
    ]);
  });

  it(`stops at ${MAX_VALUE_HINT_COLUMNS} columns`, () => {
    const tables = Array.from({ length: 10 }, (_, index) =>
      table(`t${index}`, [], null, [
        column("id"),
        column("status"),
        column("plan"),
      ])
    );
    const refs = categoryCandidates(schemaOf(...tables), createRelevance(""));
    expect(refs).toHaveLength(MAX_VALUE_HINT_COLUMNS);
    expect(refs[0]).toStrictEqual({
      column: "status",
      schema: "public",
      table: "t0",
    });
  });

  it("never samples views", () => {
    const schema: SchemaInfo = {
      schemas: [
        {
          name: "public",
          tables: [],
          views: [{ columns: [column("status")], name: "order_view" }],
        },
      ],
    };
    expect(categoryCandidates(schema, createRelevance("status"))).toStrictEqual(
      []
    );
  });
});
