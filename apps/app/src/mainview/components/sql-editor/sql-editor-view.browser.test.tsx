import type {
  EditorTransactionMessage,
  RunEditorStatementRequest,
} from "@conch/rpc";
import type { CSSProperties } from "react";

import { DbError } from "@conch/core/client";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { DatabaseConnection } from "@/lib/connections";

import { CONFIRM_ENABLE_MS } from "@/components/actions/confirm-sheet/use-enabled-after";
import { demoSchemaPeek } from "@/lib/browser-schema-stub";
import { createSqlEditorEmulator } from "@/lib/browser-sql-editor-stub";
import { createTableEmulator } from "@/lib/browser-table-stub";
import { makeConnection } from "@/test/connection-fixture";
import { emitIpcMessage } from "@/test/ipc-mock";
import { mockLauncherIpc, renderWithConnections } from "@/test/launcher-ipc";
import { wait } from "@/test/wait";

import { SqlEditorScreen } from "./sql-editor-screen";

interface SetupOptions {
  allowed?: boolean;
  grant?: boolean;
  sql?: string;
  connection?: Partial<DatabaseConnection>;
}

const FRAME = { "--panel-max-height": "640px", width: 760 } as CSSProperties;

const tokenOf = (payload: unknown) => (payload as { token: string }).token;

const send = (message: EditorTransactionMessage) =>
  emitIpcMessage("editorTransactionChanged", message);

// Drafts outlive a view, so every test works on a connection of its own.
const setup = ({
  allowed = true,
  grant = true,
  sql = "",
  connection: overrides,
}: SetupOptions = {}) => {
  const id = crypto.randomUUID();
  const connection = makeConnection({ ...overrides, id });
  const permission = { allowed };
  const deps = {
    connectionName: () => ({ environment: null, name: "analytics" }),
    isAllowed: () => permission.allowed,
  };
  const remember = vi.fn();
  const editor = createSqlEditorEmulator({
    ...deps,
    emit: send,
    preview: createTableEmulator(deps).preview,
    remember,
  });
  const calls = {
    run: vi.fn(editor.run),
    setWriteActionsAllowed: vi.fn(() => {
      permission.allowed = grant;
      return { allowed: grant };
    }),
  };
  mockLauncherIpc({
    connections: [connection],
    handlers: {
      cancelEditorRun: () => null,
      discardActionToken: (payload) => {
        editor.discard(tokenOf(payload));
        return null;
      },
      executeAction: (payload) => editor.execute(tokenOf(payload)),
      getEditorTransaction: () => editor.getTransaction({ connectionId: id }),
      peekSchema: () => demoSchemaPeek(),
      prepareEditorCommit: () => editor.prepareCommit({ connectionId: id }),
      prepareEditorStatement: (payload) =>
        editor.prepareStatement(
          payload as Parameters<typeof editor.prepareStatement>[0]
        ),
      runEditorStatement: (payload) =>
        calls.run(payload as RunEditorStatementRequest),
      setWriteActionsAllowed: calls.setWriteActionsAllowed,
    },
  });
  const onBack = vi.fn();
  const view = renderWithConnections(
    <div data-testid="editor-harness" style={FRAME}>
      <SqlEditorScreen connectionId={id} onBack={onBack} sql={sql} />
    </div>
  );
  const screen = page.getByTestId("editor-harness");
  const field = screen.getByRole("textbox", { name: "SQL" });
  return { calls, field, id, onBack, remember, screen, view };
};

type Setup = ReturnType<typeof setup>;

const ready = async (options?: SetupOptions): Promise<Setup> => {
  const view = setup(options);
  await expect.element(view.field).toHaveFocus();
  return view;
};

const runAll = () =>
  userEvent.keyboard("{Meta>}{Shift>}{Enter}{/Shift}{/Meta}");
const runOne = () => userEvent.keyboard("{Meta>}{Enter}{/Meta}");
const commit = () => userEvent.keyboard("{Meta>}s{/Meta}");

const tab = ({ screen }: Setup, name: string | RegExp) =>
  screen.getByRole("tab", { name });

const transactionBar = ({ screen }: Setup) =>
  screen.getByRole("group", { name: "Open transaction" });

const sentSql = ({ calls }: Setup) =>
  calls.run.mock.calls.map(([request]) => request.sql);

describe("writing SQL", () => {
  it("opens with the SQL it was given and the cursor at its end", async () => {
    const view = await ready({ sql: "SELECT 1" });
    await userEvent.keyboard(" + 1");
    await expect.element(view.field).toHaveTextContent("SELECT 1 + 1");
  });

  it("completes tables, then the columns of the table it names", async () => {
    const view = await ready({ sql: "SELECT  FROM orders" });
    await userEvent.keyboard("{Home}{ArrowRight>7/}tot");
    const option = view.screen.getByRole("option", { name: /total/ });
    await expect.element(option.first()).toBeVisible();
    await wait(100);
    await userEvent.keyboard("{Enter}");
    await expect
      .element(view.field)
      .toHaveTextContent("SELECT total FROM orders");
  });

  it("keeps the draft for the next time it opens", async () => {
    const view = await ready({ sql: "SELECT 41" });
    view.view.unmount();
    renderWithConnections(
      <SqlEditorScreen connectionId={view.id} onBack={vi.fn()} sql="" />
    );
    await expect
      .element(page.getByRole("textbox", { name: "SQL" }))
      .toHaveTextContent("SELECT 41");
  });
});

describe("running statements", () => {
  it("runs the statement the cursor is in", async () => {
    const view = await ready({ sql: "SELECT 1;\nSELECT * FROM orders" });
    await runOne();
    await expect.element(tab(view, "SELECT · 50+")).toBeVisible();
    await expect
      .element(view.screen.getByRole("columnheader", { name: /customer_id/ }))
      .toBeVisible();
    expect(sentSql(view)).toStrictEqual(["SELECT * FROM orders"]);
    await expect.element(view.field).toHaveFocus();
  });

  it("runs a script in order and steps through its results", async () => {
    const view = await ready({ sql: "SELECT 1;\nSELECT * FROM orders" });
    await runAll();
    await expect
      .element(tab(view, "SELECT · 50+"))
      .toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Meta>}1{/Meta}");
    await expect
      .element(tab(view, "SELECT · 1"))
      .toHaveAttribute("aria-selected", "true");
    tab(view, "SELECT · 1").element().focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(tab(view, "SELECT · 50+")).toHaveFocus();
  });

  it("stops a script at the first error", async () => {
    const view = await ready({
      sql: "SELECT * FROM nowhere;\nSELECT * FROM orders",
    });
    await runAll();
    await expect
      .element(view.screen.getByText('relation "nowhere" does not exist'))
      .toBeVisible();
    await expect.element(tab(view, "SELECT · failed")).toBeVisible();
    expect(view.calls.run).toHaveBeenCalledOnce();
  });

  it("says so when there is nothing to run", async () => {
    const view = await ready();
    await runOne();
    await expect
      .element(view.screen.getByText("There is no statement to run."))
      .toBeVisible();
  });

  it("asks for History only for a short script", async () => {
    const view = await ready({
      sql: Array.from({ length: 11 }, (_, index) => `SELECT ${index}`).join(
        ";\n"
      ),
    });
    await runAll();
    await vi.waitFor(() => expect(view.calls.run).toHaveBeenCalledTimes(11), {
      timeout: 5000,
    });
    expect(view.remember).not.toHaveBeenCalled();
  });

  it("asks once to allow changes, then runs the statement", async () => {
    const view = await ready({
      allowed: false,
      sql: "UPDATE orders SET total = 1",
    });
    await runOne();
    await expect.element(tab(view, "UPDATE · 1 row changed")).toBeVisible();
    expect(view.calls.setWriteActionsAllowed).toHaveBeenCalledOnce();
  });

  it("changes nothing when changes stay off", async () => {
    const view = await ready({
      allowed: false,
      grant: false,
      sql: "UPDATE orders SET total = 1",
    });
    await runOne();
    await expect
      .element(view.screen.getByText("Changes are off for analytics."))
      .toBeVisible();
    expect(transactionBar(view).query()).toBeNull();
  });
});

describe("transactions", () => {
  it("shows an open transaction and commits it after a review", async () => {
    const view = await ready({ sql: "UPDATE orders SET total = 1" });
    await runOne();
    await expect
      .element(transactionBar(view))
      .toHaveTextContent("1 statement, 1 row not saved yet");
    await commit();
    const sheet = view.screen.getByRole("alertdialog");
    await expect.element(sheet).toBeVisible();
    await expect.element(sheet).toHaveTextContent("Commit 1 statement");
    await wait(CONFIRM_ENABLE_MS + 50);
    await runOne();
    await expect
      .element(tab(view, "COMMIT · Committed · 1 row changed"))
      .toBeVisible();
    await expect.element(transactionBar(view)).not.toBeInTheDocument();
  });

  it("keeps the transaction when the review is cancelled", async () => {
    const view = await ready({ sql: "UPDATE orders SET total = 1" });
    await runOne();
    await expect.element(transactionBar(view)).toBeVisible();
    await commit();
    const sheet = view.screen.getByRole("alertdialog");
    await expect.element(sheet).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet).not.toBeInTheDocument();
    await expect.element(transactionBar(view)).toBeVisible();
    await expect.element(view.field).toHaveFocus();
  });

  it("goes on with the script after the commit in its middle", async () => {
    const view = await ready({
      sql: "BEGIN;\nUPDATE orders SET total = 1;\nCOMMIT;\nSELECT 7",
    });
    await runAll();
    await expect.element(view.screen.getByRole("alertdialog")).toBeVisible();
    expect(sentSql(view)).not.toContain("SELECT 7");
    await wait(CONFIRM_ENABLE_MS + 50);
    await runOne();
    await expect.element(tab(view, "SELECT · 1")).toBeVisible();
    expect(sentSql(view).at(-1)).toBe("SELECT 7");
  });

  it("rolls back from the bar", async () => {
    const view = await ready({ sql: "DELETE FROM orders" });
    await runOne();
    await transactionBar(view)
      .getByRole("button", { name: "Roll Back" })
      .click();
    await expect.element(transactionBar(view)).not.toBeInTheDocument();
    await expect
      .element(tab(view, "ROLLBACK · Transaction closed"))
      .toBeVisible();
  });

  it("confirms a statement that cannot be undone", async () => {
    const view = await ready({ sql: "VACUUM orders" });
    await runOne();
    const sheet = view.screen.getByRole("alertdialog");
    await expect.element(sheet).toHaveTextContent("Run without a transaction");
    await wait(CONFIRM_ENABLE_MS + 50);
    await runOne();
    await expect
      .element(tab(view, "VACUUM · Statement finished"))
      .toBeVisible();
  });

  it("explains a transaction that ended by itself", async () => {
    const view = await ready({ sql: "DELETE FROM orders" });
    await runOne();
    await expect.element(transactionBar(view)).toBeVisible();
    send({
      connectionId: view.id,
      reason: "Conch rolled it back.",
      transaction: null,
    });
    await expect
      .element(view.screen.getByText("Conch rolled it back."))
      .toBeVisible();
    await expect.element(transactionBar(view)).not.toBeInTheDocument();
  });
});

describe("leaving", () => {
  it("goes back at once when nothing is open", async () => {
    const view = await ready();
    await view.screen
      .getByRole("button", { exact: true, name: "Back" })
      .click();
    expect(view.onBack).toHaveBeenCalledOnce();
  });

  it("asks before it rolls back and leaves", async () => {
    const view = await ready({ sql: "DELETE FROM orders" });
    await runOne();
    await expect.element(transactionBar(view)).toBeVisible();
    const back = view.screen.getByRole("button", { exact: true, name: "Back" });
    await back.click();
    await expect
      .element(view.screen.getByText(/Press Esc again to roll it back/))
      .toBeVisible();
    expect(view.onBack).not.toHaveBeenCalled();
    await back.click();
    expect(view.onBack).toHaveBeenCalledOnce();
    expect(sentSql(view).at(-1)).toBe("ROLLBACK");
  });
});

describe("actions menu", () => {
  it("runs an action and hands focus back", async () => {
    const view = await ready({ sql: "SELECT 1; SELECT 2" });
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await view.screen.getByText("Run All", { exact: true }).click();
    await expect.element(tab(view, "SELECT · 1").first()).toBeVisible();
    await vi.waitFor(() => expect(view.calls.run).toHaveBeenCalledTimes(2));
    await expect.element(view.field).toHaveFocus();
  });
});

describe("engines", () => {
  it("shows nothing for a connection that is gone", async () => {
    mockLauncherIpc();
    renderWithConnections(
      <div data-testid="gone">
        <SqlEditorScreen connectionId="gone" onBack={vi.fn()} sql="" />
      </div>
    );
    await expect.element(page.getByTestId("gone")).toBeEmptyDOMElement();
  });

  it("shows a server error as it came", async () => {
    const view = await ready({ sql: "SELECT 1" });
    view.calls.run.mockImplementationOnce(() => {
      throw new DbError("TIMEOUT", "The server took too long.");
    });
    await runOne();
    await expect
      .element(view.screen.getByText("The server took too long."))
      .toBeVisible();
  });
});
