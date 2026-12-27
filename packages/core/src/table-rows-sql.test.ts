import { describe, expect, it } from "vitest";

import type { TableRef } from "./table-rows-sql.ts";
import type { DialectType } from "./types.ts";

import {
  deleteRowSql,
  insertRowSql,
  supportsTableRows,
  tablePageSql,
  updateRowSql,
} from "./table-rows-sql.ts";
import { column, key, table } from "./test-table.ts";

const HOSTILE = "x'; drop table t; --";

const ref = (
  dialect: DialectType,
  schema: string | null = "shop"
): TableRef => ({
  dialect,
  schema,
  table: table([
    key("id", "bigint"),
    column("status", "text"),
    column("photo", dialect === "postgresql" ? "bytea" : "blob"),
  ]),
});

const ROW = ["9007199254740993", "new", null];
const page = { filter: "", limit: 101, offset: 0 };

describe("supportsTableRows", () => {
  it.each([
    ["postgresql", true],
    ["tsql", true],
    ["clickhouse", false],
    [null, false],
  ] as const)("%s → %s", (dialect, supported) => {
    expect(supportsTableRows(dialect)).toBe(supported);
  });
});

describe("tablePageSql", () => {
  it("pages in key order", () => {
    expect(
      tablePageSql(ref("postgresql"), { ...page, offset: 100 })
    ).toStrictEqual({
      params: [],
      sql: 'SELECT "id", "status", "photo" FROM "shop"."orders" ORDER BY "id" LIMIT 101 OFFSET 100',
    });
  });

  it("orders SQL Server pages even without a key", () => {
    const keyless = { ...ref("tsql"), table: table([column("a", "int")]) };
    expect(tablePageSql(keyless, page).sql).toBe(
      "SELECT [a] FROM [shop].[orders] ORDER BY (SELECT NULL) OFFSET 0 ROWS FETCH NEXT 101 ROWS ONLY"
    );
  });

  it("binds a comparison", () => {
    const query = tablePageSql(ref("postgresql"), {
      ...page,
      filter: `status = ${HOSTILE}`,
    });
    expect(query.params).toStrictEqual([HOSTILE]);
    expect(query.sql).toContain('WHERE "status" = $1 ORDER BY');
  });

  it("searches the columns that hold text and escapes the pattern", () => {
    const query = tablePageSql(ref("postgresql"), { ...page, filter: "50%_A" });
    expect(query.params).toStrictEqual(["%50!%!_a%", "%50!%!_a%"]);
    expect(query.sql).toContain(
      `WHERE LOWER(CAST("id" AS TEXT)) LIKE $1 ESCAPE '!' OR LOWER(CAST("status" AS TEXT)) LIKE $2 ESCAPE '!'`
    );
    expect(query.sql).not.toContain('CAST("photo"');
  });

  it.each([
    ["status = null", 'WHERE "status" IS NULL'],
    ["status != null", 'WHERE "status" IS NOT NULL'],
    ["status ~ x", `WHERE LOWER(CAST("status" AS TEXT)) LIKE $1 ESCAPE '!'`],
  ])("filters %s", (filter, where) => {
    expect(tablePageSql(ref("postgresql"), { ...page, filter }).sql).toContain(
      where
    );
  });

  it.each([-1, 1.5, Number.NaN])("refuses offset %s", (offset) => {
    expect(() => tablePageSql(ref("postgresql"), { ...page, offset })).toThrow(
      expect.objectContaining({ code: "INVALID_LIMIT" })
    );
  });
});

describe("updateRowSql", () => {
  it.each([
    [
      "postgresql",
      'UPDATE "shop"."orders" SET "status" = $1 WHERE "id" = $2',
      'SELECT "status" FROM "shop"."orders" WHERE "id" = $1 FOR UPDATE',
    ],
    [
      "mysql",
      "UPDATE `shop`.`orders` SET `status` = ? WHERE `id` = ?",
      "SELECT `status` FROM `shop`.`orders` WHERE `id` = ? FOR UPDATE",
    ],
    [
      "tsql",
      "UPDATE [shop].[orders] SET [status] = @p1 WHERE [id] = @p2",
      "SELECT [status] FROM [shop].[orders] WITH (UPDLOCK, ROWLOCK) WHERE [id] = @p1",
    ],
    [
      "duckdb",
      'UPDATE "shop"."orders" SET "status" = CAST(? AS text) WHERE "id" = CAST(? AS bigint)',
      'SELECT "status" FROM "shop"."orders" WHERE "id" = CAST(? AS bigint)',
    ],
  ] as const)(
    "locks, checks and writes one row on %s",
    (dialect, sql, check) => {
      expect(
        updateRowSql(ref(dialect), ROW, { status: HOSTILE })
      ).toStrictEqual({
        check: { expected: ["new"], params: [ROW[0]], sql: check },
        params: [HOSTILE, ROW[0]],
        sql,
      });
    }
  );

  it("finds the row by its old key when the key changes", () => {
    expect(updateRowSql(ref("sqlite"), ROW, { id: "5" }).params).toStrictEqual([
      "5",
      ROW[0],
    ]);
  });

  it.each([
    ["NO_CHANGES", ref("sqlite"), ROW, {}],
    ["COLUMN_MISSING", ref("sqlite"), ROW, { gone: "x" }],
    [
      "NO_ROW_KEY",
      { ...ref("sqlite"), table: table([column("status", "text")]) },
      ["new"],
      { status: "x" },
    ],
    ["KEY_UNREADABLE", ref("sqlite"), [null, "new", null], { status: "x" }],
  ])("refuses with %s", (code, target, row, values) => {
    expect(() => updateRowSql(target, row, values)).toThrow(
      expect.objectContaining({ code })
    );
  });
});

describe("deleteRowSql", () => {
  it("checks every column before deleting", () => {
    expect(deleteRowSql(ref("sqlite"), ROW)).toStrictEqual({
      check: {
        expected: ROW,
        params: [ROW[0]],
        sql: 'SELECT "id", "status", "photo" FROM "shop"."orders" WHERE "id" = ?',
      },
      params: [ROW[0]],
      sql: 'DELETE FROM "shop"."orders" WHERE "id" = ?',
    });
  });
});

describe("insertRowSql", () => {
  it("binds the values it is given", () => {
    expect(
      insertRowSql(ref("postgresql"), { id: "5", status: null })
    ).toStrictEqual({
      check: null,
      params: ["5", null],
      sql: 'INSERT INTO "shop"."orders" ("id", "status") VALUES ($1, $2)',
    });
  });

  it("leaves an empty row to the defaults", () => {
    expect(insertRowSql(ref("postgresql"), {}).sql).toBe(
      'INSERT INTO "shop"."orders" DEFAULT VALUES'
    );
    expect(insertRowSql(ref("mysql"), {}).sql).toBe(
      "INSERT INTO `shop`.`orders` () VALUES ()"
    );
  });
});
