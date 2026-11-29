import { describe, expect, it } from "vitest";

import type { SeedTable } from "./messy-schema.ts";

import { EVAL_NOW } from "./eval-case.ts";
import {
  buildMessyData,
  MESSY_NOTES,
  MESSY_SCHEMA,
  stamp,
} from "./messy-schema.ts";

const FUTURE_COLUMNS = new Set(["due_at", "expires_at"]);
const TIMESTAMP = /^\d{4}-\d{2}-\d{2} /;

const isLateEvent = (
  table: SeedTable,
  index: number,
  value: unknown,
  today: string
): boolean =>
  !FUTURE_COLUMNS.has(table.columns[index] ?? "") &&
  typeof value === "string" &&
  TIMESTAMP.test(value) &&
  value > today;

const lateEvents = (tables: readonly SeedTable[], today: string): unknown[] =>
  tables.flatMap((table) =>
    table.rows.flatMap((row) =>
      row.filter((value, index) => isLateEvent(table, index, value, today))
    )
  );

const createdTables = MESSY_SCHEMA.flatMap((statement) => {
  const name = /^CREATE TABLE (\w+)/.exec(statement)?.[1];
  return name ? [name] : [];
});

describe("buildMessyData", () => {
  const tables = buildMessyData(EVAL_NOW);

  it("builds the same data every time", () => {
    expect(buildMessyData(EVAL_NOW)).toStrictEqual(tables);
  });

  it("fills every table of the 40-table schema with rows of the right width", () => {
    expect(createdTables).toHaveLength(40);
    expect(tables.map((table) => table.name).toSorted()).toStrictEqual(
      createdTables.toSorted()
    );
    expect(
      tables.filter((table) => table.rows.length === 0).map(({ name }) => name)
    ).toStrictEqual([]);
    expect(
      tables
        .filter((table) =>
          table.rows.some((row) => row.length !== table.columns.length)
        )
        .map(({ name }) => name)
    ).toStrictEqual([]);
  });

  it("never dates an event after the eval's today", () => {
    const late = lateEvents(tables, stamp(EVAL_NOW.getTime()));
    expect(late).toStrictEqual([]);
  });

  it("writes down the facts the needs-notes cases depend on", () => {
    expect(MESSY_NOTES).toContain("usr.status codes");
    expect(MESSY_NOTES).toContain("acct_tx.kind codes");
    expect(MESSY_NOTES).toContain("orders_archive");
  });
});
