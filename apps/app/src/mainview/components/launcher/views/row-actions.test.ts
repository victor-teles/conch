import { describe, expect, it, vi } from "vitest";

import { INITIAL_STATE } from "@/components/connection-form/connection-form-state";
import { secondActionOf } from "@/components/launcher/actions/menu-action";
import { rootCommands } from "@/components/launcher/root-commands";
import { makeConnection } from "@/test/connection-fixture";
import { makeRecent } from "@/test/widget-fixtures";

import type { RowMenuItem } from "./row-actions";

import { isRowMenuItem, rowActions, rowMenuTitle } from "./row-actions";

const connection = makeConnection({ id: "analytics", name: "analytics" });
const [command] = rootCommands({
  addConnection: vi.fn(),
  addSample: null,
  dismiss: vi.fn(),
  exportAll: vi.fn(),
  newApp: vi.fn(),
  newBoard: vi.fn(),
  newSourceWidget: vi.fn(),
  openActivity: vi.fn(),
  openEditor: vi.fn(),
  openHistory: vi.fn(),
  openImport: vi.fn(),
  openSettings: vi.fn(),
  openThemes: vi.fn(),
  openWelcome: vi.fn(),
  revealLog: vi.fn(),
  sendFeedback: vi.fn(),
  startMode: vi.fn(),
});
if (!command) {
  throw new Error("missing command");
}

const tableItem = {
  id: "table-orders",
  kind: "table" as const,
  opens: true,
  schema: "public",
  table: {
    columns: [],
    foreignKeys: [],
    indexes: [],
    name: "orders",
    rowEstimate: null,
  },
  type: "table" as const,
};

const ITEMS: RowMenuItem[] = [
  { connection, id: "ask", kind: "ask", prompt: "revenue" },
  { connection, id: "sql", kind: "sql", sql: "select 1" },
  {
    connection,
    id: "lookup",
    kind: "lookup",
    origin: "typed",
    value: { kind: "email", value: "ada@example.com" },
  },
  tableItem,
  { ask: makeRecent(), id: "recent-1", kind: "recent" },
  {
    alert: {
      firedAt: "2026-11-20T00:00:00.000Z",
      label: "Signups dropped",
      watchId: "watch-1",
      widgetId: "w",
    },
    id: "alert-1",
    kind: "alert",
  },
  { draft: { ...INITIAL_STATE }, id: "draft-connection", kind: "draft" },
  { command, id: command.id, kind: "command" },
];

const labelsOf = (item: RowMenuItem, sqlRunnable = true) =>
  rowActions(item, { sqlRunnable }).map((action) => action.label);

const itemOf = (kind: RowMenuItem["kind"]): RowMenuItem => {
  const item = ITEMS.find((entry) => entry.kind === kind);
  if (!item) {
    throw new Error(`missing ${kind}`);
  }
  return item;
};

describe("rowActions", () => {
  it("leads every row's menu with its ↵ action", () => {
    for (const item of ITEMS) {
      const [first] = rowActions(item, { sqlRunnable: true });
      expect(first?.keys).toStrictEqual(["↩"]);
      expect(first?.id).toBe("run");
    }
  });

  it("opens typed SQL in the editor instead of asking it", () => {
    const typed = {
      ask: makeRecent({ origin: "sql" }),
      id: "recent-2",
      kind: "recent",
    } as const;
    expect(labelsOf(typed)).toStrictEqual([
      "Open in SQL Editor",
      "Copy SQL",
      "Remove from History",
    ]);
  });

  it.each([
    ["ask", ["Ask", "Copy Prompt"]],
    ["sql", ["Run", "Copy SQL", "Open in SQL Editor"]],
    ["lookup", ["Find", "Copy Value"]],
    ["table", ["Open", "Copy Table Name", "Show Columns", "Preview as SQL"]],
    [
      "recent",
      [
        "Ask Again",
        "Run SQL (no AI)",
        "Open in SQL Editor",
        "Copy SQL",
        "Copy Prompt",
        "Copy Ask Link",
        "Remove from History",
      ],
    ],
    ["alert", ["Open", "Dismiss"]],
    ["draft", ["Open Draft", "Discard Draft"]],
    ["command", [command.actionLabel]],
  ] as const)("lists the %s row's actions", (kind, labels) => {
    expect(labelsOf(itemOf(kind))).toStrictEqual(labels);
  });

  it.each([
    ["sql", "Copy SQL"],
    ["lookup", "Copy Value"],
    ["table", "Copy Table Name"],
    ["recent", "Run SQL (no AI)"],
    ["ask", undefined],
    ["command", undefined],
  ] as const)("marks the %s row's ⌘↵ action", (kind, label) => {
    const second = secondActionOf(
      rowActions(itemOf(kind), { sqlRunnable: true })
    );
    expect(second?.label).toBe(label);
  });

  it("only previews tables of an engine that cannot open them", () => {
    expect(labelsOf({ ...tableItem, opens: false })).toStrictEqual([
      "Preview Rows",
      "Copy Table Name",
      "Show Columns",
    ]);
  });

  it("disables Run SQL when the stored SQL cannot run", () => {
    const runSql = rowActions(itemOf("recent"), { sqlRunnable: false }).find(
      (action) => action.id === "run-sql"
    );
    expect(runSql?.disabled).toBeTruthy();
  });

  it("titles each menu after its row", () => {
    expect(ITEMS.map((item) => rowMenuTitle(item))).toStrictEqual([
      "revenue",
      "select 1",
      "ada@example.com",
      "orders",
      makeRecent().prompt,
      "Signups dropped",
      "New Connection",
      command.title,
    ]);
  });

  it("leaves widgets, boards and connections to their own menus", () => {
    expect(isRowMenuItem(itemOf("recent"))).toBeTruthy();
    expect(
      isRowMenuItem({ connection, id: "analytics", kind: "connection" })
    ).toBeFalsy();
  });
});
