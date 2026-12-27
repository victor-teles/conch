import { describe, expect, it } from "vitest";

import {
  boundAs,
  isEditableColumn,
  readColumn,
  rowKeyOf,
} from "./table-column.ts";
import { column, key, table } from "./test-table.ts";

const names = (columns: { name: string }[] | null) =>
  columns?.map((item) => item.name) ?? null;

const unique = (...columns: string[]) => ({
  indexes: [{ columns, isUnique: true, name: "u" }],
});

describe("isEditableColumn", () => {
  it.each([
    ["postgresql", "bytea"],
    ["mysql", "longblob"],
    ["mysql", "bit(8)"],
    ["tsql", "varbinary"],
    ["tsql", "rowversion"],
    ["tsql", "timestamp"],
    ["duckdb", "INTEGER[]"],
  ] as const)("leaves %s %s alone", (dialect, dataType) => {
    expect(isEditableColumn(dialect, column("c", dataType))).toBeFalsy();
  });

  it.each([
    ["postgresql", "bit"],
    ["postgresql", "timestamp without time zone"],
    ["postgresql", "ARRAY"],
    ["tsql", "bit"],
    ["mysql", "enum('a','b')"],
    ["duckdb", "STRUCT(a INTEGER)"],
  ] as const)("edits %s %s", (dialect, dataType) => {
    expect(isEditableColumn(dialect, column("c", dataType))).toBeTruthy();
  });
});

describe("readColumn", () => {
  it.each([
    ["postgresql", "jsonb", 'CAST("c" AS TEXT) AS "c"'],
    ["postgresql", "text", '"c"'],
    ["mysql", "decimal(30,10)", "CAST(`c` AS CHAR) AS `c`"],
    ["tsql", "money", "CONVERT(nvarchar(max), [c], 2) AS [c]"],
    ["tsql", "decimal", "CONVERT(nvarchar(max), [c]) AS [c]"],
  ] as const)("reads %s %s as %s", (dialect, dataType, sql) => {
    expect(readColumn(dialect, column("c", dataType))).toBe(sql);
  });
});

describe("boundAs", () => {
  it("names the type for DuckDB only", () => {
    const id = column("id", "BIGINT");
    expect(boundAs("duckdb", id, "?")).toBe("CAST(? AS BIGINT)");
    expect(boundAs("postgresql", id, "$1")).toBe("$1");
  });
});

describe("rowKeyOf", () => {
  it("uses the whole primary key", () => {
    expect(
      names(
        rowKeyOf(
          "postgresql",
          table([key("a", "int"), key("b", "int"), column("c", "text")])
        )
      )
    ).toStrictEqual(["a", "b"]);
  });

  it("falls back to a unique index that can't hold NULL", () => {
    const slug = column("slug", "text", { isNullable: false });
    expect(
      names(rowKeyOf("postgresql", table([slug], unique("slug"))))
    ).toStrictEqual(["slug"]);
  });

  it.each([
    ["no key", table([column("a", "int")])],
    ["a nullable unique column", table([column("a", "int")], unique("a"))],
    ["an expression index", table([column("a", "int")], unique("lower(a)"))],
    ["a float key", table([key("a", "double precision")])],
    ["a binary key", table([key("a", "bytea")])],
  ])("finds none with %s", (_label, item) => {
    expect(rowKeyOf("postgresql", item)).toBeNull();
  });
});
