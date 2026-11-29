import type { DatabaseConnection, TabularResult } from "@conch/core";
import type { Widget } from "@conch/rpc";

import { describe, expect, it, vi } from "vitest";

import type { AskContextTarget } from "./ask-context-ports.ts";
import type { ValueHintCache } from "./value-hints.ts";

import { askContextPorts, examplesFor } from "./ask-context-ports.ts";

const widget = (
  name: string,
  source: Partial<Extract<Widget["source"], { kind: "sql" }>> = {}
): Widget => ({
  createdAt: "2026-11-20T12:00:00.000Z",
  id: name,
  lastRunAt: null,
  lastValues: {},
  name,
  params: [],
  prompt: "",
  source: {
    connectionId: "pg",
    database: null,
    dialect: "postgresql",
    kind: "sql",
    sqlTemplate: `select '${name}'`,
    ...source,
  },
  spec: { formats: {}, title: name, version: 2, view: { kind: "table" } },
  updatedAt: "2026-11-20T12:00:00.000Z",
  version: 2,
  view: "table",
});

const connection = (
  overrides: Partial<DatabaseConnection> = {}
): DatabaseConnection => ({
  createdAt: "2026-11-20T12:00:00.000Z",
  database: "app",
  host: "localhost",
  id: "pg",
  lastConnectedAt: null,
  name: "App",
  password: "",
  pinned: false,
  port: 5432,
  type: "postgresql",
  username: "app",
  ...overrides,
});

const emptyResult: TabularResult = {
  columns: [],
  executionTimeMs: 0,
  isTruncated: false,
  resultType: "tabular",
  rowCount: 0,
  rows: [],
};

const targetFor = (
  overrides: Partial<DatabaseConnection> = {},
  dialect: AskContextTarget["dialect"] = "postgresql"
): AskContextTarget => ({
  connection: connection(overrides),
  database: "app",
  dialect,
  run: vi.fn().mockResolvedValue(emptyResult),
});

const cache = (): ValueHintCache => ({
  invalidate: vi.fn(),
  load: vi.fn().mockResolvedValue(new Map()),
});

describe("examplesFor", () => {
  it("keeps the SQL widgets of the same connection and database", () => {
    const widgets = [
      widget("Paid orders"),
      widget("Other database", { database: "warehouse" }),
      widget("Same database", { database: "app" }),
      widget("Other connection", { connectionId: "mysql" }),
    ];
    expect(examplesFor(widgets, "pg", "app")).toStrictEqual([
      { sql: "select 'Paid orders'", title: "Paid orders" },
      { sql: "select 'Same database'", title: "Same database" },
    ]);
  });
});

describe("askContextPorts", () => {
  it("passes the owner's notes", () => {
    const ports = askContextPorts(
      {},
      targetFor({ aiNotes: "  revenue = paid  " })
    );
    expect(ports.notes).toBe("revenue = paid");
  });

  it("sends value hints from a dev connection", () => {
    const ports = askContextPorts(
      { valueHints: cache() },
      targetFor({ environment: "dev" })
    );
    expect(ports.loadValueHints).toBeDefined();
  });

  it("sends no value hints from a prod connection unless the user turned them on", () => {
    const deps = { valueHints: cache() };
    expect(
      askContextPorts(deps, targetFor({ environment: "prod" })).loadValueHints
    ).toBeUndefined();
    expect(
      askContextPorts(
        deps,
        targetFor({ environment: "prod", valueHints: true })
      ).loadValueHints
    ).toBeDefined();
  });

  it("sends no value hints when the user turned them off", () => {
    const ports = askContextPorts(
      { valueHints: cache() },
      targetFor({ valueHints: false })
    );
    expect(ports.loadValueHints).toBeUndefined();
  });

  it("loads the examples of this connection", async () => {
    const listWidgets = vi
      .fn()
      .mockResolvedValue([
        widget("Paid orders"),
        widget("x", { connectionId: "y" }),
      ]);
    const ports = askContextPorts({ listWidgets }, targetFor());
    await expect(ports.loadExamples?.()).resolves.toStrictEqual([
      { sql: "select 'Paid orders'", title: "Paid orders" },
    ]);
  });

  it("gives a MongoDB or Redis ask notes only", () => {
    const ports = askContextPorts(
      { listWidgets: vi.fn(), valueHints: cache() },
      targetFor({ aiNotes: "orders.status is text" }, null)
    );
    expect(ports).toStrictEqual({ notes: "orders.status is text" });
  });

  it("samples through the read-only runner of the target", async () => {
    const valueHints = cache();
    const target = targetFor();
    const ports = askContextPorts({ valueHints }, target);
    const columns = [{ column: "status", schema: "public", table: "orders" }];
    const { signal } = new AbortController();
    await ports.loadValueHints?.(columns, signal);
    expect(valueHints.load).toHaveBeenCalledWith(
      {
        connectionId: "pg",
        database: "app",
        dialect: "postgresql",
        run: target.run,
      },
      columns,
      signal
    );
  });
});
