import { describe, expect, it } from "vitest";

import type { DialectType } from "./types";

import {
  changesRows,
  splitSqlStatements,
  statementAt,
  statementVerb,
} from "./sql-statements";

const texts = (sql: string, dialect: DialectType = "postgresql") =>
  splitSqlStatements(sql, dialect).map(({ text }) => text);

describe("splitSqlStatements", () => {
  it("splits on semicolons and drops empty statements", () => {
    expect(texts("select 1;\n\n;select 2 ; ")).toStrictEqual([
      "select 1",
      "select 2",
    ]);
    expect(texts("  -- nothing here\n")).toStrictEqual([]);
  });

  it.each<[string, DialectType, string[]]>([
    ["select ';' ; select 2", "postgresql", ["select ';'", "select 2"]],
    ["select 'it''s;'; select 2", "sqlite", ["select 'it''s;'", "select 2"]],
    [
      String.raw`select E'a\';b'; select 2`,
      "postgresql",
      [String.raw`select E'a\';b'`, "select 2"],
    ],
    [
      String.raw`select 'a\'; select 2`,
      "postgresql",
      [String.raw`select 'a\'`, "select 2"],
    ],
    [
      String.raw`select 'a\';b'; select 2`,
      "mysql",
      [String.raw`select 'a\';b'`, "select 2"],
    ],
    ['select ";" ; select 2', "duckdb", ['select ";"', "select 2"]],
    ["select [a;b]; select 2", "tsql", ["select [a;b]", "select 2"]],
    ["select 1 -- a;b\n; select 2", "sqlite", ["select 1 -- a;b", "select 2"]],
    ["select 1 # a;b\n; select 2", "mysql", ["select 1 # a;b", "select 2"]],
    [
      "select /* a /* b; */ ; */ 1; select 2",
      "postgresql",
      ["select /* a /* b; */ ; */ 1", "select 2"],
    ],
    [
      "do $x$ begin a; b; end $x$; select 2",
      "postgresql",
      ["do $x$ begin a; b; end $x$", "select 2"],
    ],
    ["select 'open; select 2", "sqlite", ["select 'open; select 2"]],
  ])("reads the quotes of %s", (sql, dialect, expected) => {
    expect(texts(sql, dialect)).toStrictEqual(expected);
  });

  it("keeps the body of a trigger together", () => {
    const trigger =
      "create trigger t after insert on a begin update b set n = case when 1 then 2 end; delete from c; end";
    expect(texts(`${trigger}; select 1`, "sqlite")).toStrictEqual([
      trigger,
      "select 1",
    ]);
  });

  it("keeps the body of a procedure together", () => {
    const procedure =
      "create procedure p() begin if x then select 1; end if; case x when 1 then select 2; end case; end";
    expect(texts(`${procedure}; select 3`, "mysql")).toStrictEqual([
      procedure,
      "select 3",
    ]);
  });

  it("does not take a transaction for a body", () => {
    expect(texts("begin; select 1; end; select 2")).toHaveLength(4);
  });

  it("splits a SQL Server script on GO", () => {
    expect(
      texts("select 1\nGO\nselect 2; select 3\ngo 5\n", "tsql")
    ).toStrictEqual(["select 1", "select 2", "select 3"]);
  });

  it.each([
    "declare @x int = 1; select @x",
    "begin try select 1; end try begin catch select 2; end catch",
    "create procedure p as select 1; select 2",
  ])("keeps a SQL Server batch that shares state whole: %s", (sql) => {
    expect(texts(`${sql}\ngo\nselect 9`, "tsql")).toStrictEqual([
      sql,
      "select 9",
    ]);
  });

  it("splits a SQL Server transaction", () => {
    expect(
      texts("begin tran; delete from a; rollback tran", "tsql")
    ).toHaveLength(3);
  });
});

describe("statementAt", () => {
  const sql = "select 1;\n\nselect 2;";
  const at = (position: number) =>
    statementAt(splitSqlStatements(sql, "postgresql"), position)?.text;

  it("finds the statement around the cursor", () => {
    expect([at(0), at(9), at(11), at(20)]).toStrictEqual([
      "select 1",
      "select 1",
      "select 2",
      "select 2",
    ]);
  });

  it("falls back to the statement before the cursor", () => {
    expect(at(10)).toBe("select 1");
    expect(statementAt([], 0)).toBeNull();
  });
});

describe("statementVerb", () => {
  it.each([
    ["-- why\nUPDATE a SET b = 1", "update"],
    ["(select 1)", "select"],
    ["with a as (delete from b returning *) select * from a", "select"],
    ["with a as (select 1) insert into b select * from a", "insert"],
    ["vacuum", "vacuum"],
    ["", ""],
  ])("reads %s", (sql, verb) => {
    expect(statementVerb(sql, "postgresql")).toBe(verb);
  });

  it("knows which statements change rows", () => {
    expect(changesRows("replace into a values (1)", "mysql")).toBeTruthy();
    expect(changesRows("create table a (b int)", "mysql")).toBeFalsy();
  });
});
