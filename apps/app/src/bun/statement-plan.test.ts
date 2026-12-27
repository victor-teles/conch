import type { DialectType } from "@conch/core";

import { describe, expect, it } from "vitest";

import { planStatement } from "./statement-plan.ts";

const kindOf = (sql: string, dialect: DialectType) =>
  planStatement(sql, dialect).kind;

describe("statement plans", () => {
  it.each([
    ["postgresql", "SELECT 1"],
    ["postgresql", "-- totals\nWITH t AS (SELECT 1) SELECT * FROM t"],
    ["sqlite", "PRAGMA table_info(orders)"],
    ["duckdb", "FROM orders"],
    ["duckdb", "SUMMARIZE orders"],
    ["mysql", "SHOW TABLES"],
  ] as [DialectType, string][])("%s reads: %s", (dialect, sql) => {
    expect(kindOf(sql, dialect)).toBe("read");
  });

  it.each([
    ["postgresql", "UPDATE orders SET paid = true"],
    ["postgresql", "CREATE TABLE t (id int)"],
    ["postgresql", "WITH gone AS (DELETE FROM t RETURNING *) SELECT 1"],
    ["postgresql", "REFRESH MATERIALIZED VIEW CONCURRENTLY totals"],
    ["postgresql", "SELECT * FROM orders FOR UPDATE"],
    ["mysql", "INSERT INTO t VALUES (1)"],
    ["sqlite", "CREATE TABLE t (id int)"],
    ["tsql", "DECLARE @n int = 1; UPDATE t SET n = @n"],
    ["tsql", "CREATE PROCEDURE p AS BEGIN TRAN; COMMIT"],
  ] as [DialectType, string][])("%s writes: %s", (dialect, sql) => {
    expect(kindOf(sql, dialect)).toBe("write");
  });

  it.each([
    ["postgresql", "VACUUM orders"],
    ["postgresql", "CREATE INDEX CONCURRENTLY i ON t (a)"],
    ["postgresql", "DROP DATABASE old"],
    ["postgresql", "ALTER SYSTEM SET work_mem = '64MB'"],
    ["mysql", "CREATE TABLE t (id int)"],
    ["mysql", "TRUNCATE t"],
    ["sqlite", "PRAGMA journal_mode = WAL"],
    ["tsql", "ALTER DATABASE shop SET RECOVERY SIMPLE"],
    ["duckdb", "CHECKPOINT"],
  ] as [DialectType, string][])("%s runs alone: %s", (dialect, sql) => {
    expect(kindOf(sql, dialect)).toBe("outside");
  });

  it.each([
    ["postgresql", "BEGIN", "begin"],
    ["postgresql", "START TRANSACTION", "begin"],
    ["tsql", "BEGIN TRAN", "begin"],
    ["postgresql", "COMMIT", "commit"],
    ["sqlite", "END", "commit"],
    ["mysql", "ROLLBACK", "rollback"],
    ["postgresql", "ABORT", "rollback"],
  ] as [DialectType, string, string][])("%s: %s", (dialect, sql, kind) => {
    expect(kindOf(sql, dialect)).toBe(kind);
  });

  it.each([
    ["postgresql", "SAVEPOINT a"],
    ["postgresql", "ROLLBACK TO SAVEPOINT a"],
    ["tsql", "SAVE TRAN a"],
    ["postgresql", "PREPARE TRANSACTION 'x'"],
    ["postgresql", "COMMIT PREPARED 'x'"],
    ["tsql", "IF 1 = 1 BEGIN UPDATE t SET a = 1; COMMIT END"],
  ] as [DialectType, string][])("%s refuses: %s", (dialect, sql) => {
    expect(kindOf(sql, dialect)).toBe("refused");
  });

  it("leaves words in strings and quoted names alone", () => {
    expect(kindOf(`UPDATE t SET "commit" = 'COMMIT; ROLLBACK'`, "tsql")).toBe(
      "write"
    );
  });
});
