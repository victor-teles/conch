import type {
  OpenTableRequest,
  PrepareRowChangesRequest,
  RowChange,
} from "@conch/rpc";
import type { CSSProperties } from "react";

import { DbError } from "@conch/core/client";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { CONFIRM_ENABLE_MS } from "@/components/actions/confirm-sheet/use-enabled-after";
import { createTableEmulator } from "@/lib/browser-table-stub";
import { setPlatform } from "@/lib/platform";
import { makeConnection } from "@/test/connection-fixture";
import { mockLauncherIpc, renderWithConnections } from "@/test/launcher-ipc";
import { wait } from "@/test/wait";

import { TableRowsView } from "./table-rows-view";

type Emulator = ReturnType<typeof createTableEmulator>;

interface SetupOptions {
  allowed?: boolean;
  grant?: boolean;
  table?: string;
  openTable?: Emulator["openTable"];
}

const rowsStub = (isAllowed: () => boolean) =>
  createTableEmulator({
    connectionName: () => ({ environment: null, name: "analytics" }),
    isAllowed,
  });

const tokenOf = (payload: unknown) => (payload as { token: string }).token;

const FRAME = { "--panel-max-height": "640px", width: 760 } as CSSProperties;

const setup = ({
  allowed = true,
  grant = true,
  table = "orders",
  openTable,
}: SetupOptions = {}) => {
  const permission = { allowed };
  const tables = rowsStub(() => permission.allowed);
  const calls = {
    openTable: vi.fn(openTable ?? tables.openTable),
    prepareRowChanges: vi.fn(tables.prepareRowChanges),
    setWriteActionsAllowed: vi.fn(() => {
      permission.allowed = grant;
      return { allowed: grant };
    }),
  };
  const store = mockLauncherIpc({
    connections: [makeConnection({ id: "analytics", name: "analytics" })],
    handlers: {
      discardActionToken: (payload) => {
        tables.discard(tokenOf(payload));
        return null;
      },
      executeAction: (payload) => tables.execute(tokenOf(payload)),
      openTable: (payload) => calls.openTable(payload as OpenTableRequest),
      prepareRowChanges: (payload) =>
        calls.prepareRowChanges(payload as PrepareRowChangesRequest),
      setWriteActionsAllowed: calls.setWriteActionsAllowed,
    },
  });
  store.active = { connectionId: "analytics", database: null };
  const onBack = vi.fn();
  renderWithConnections(
    <div data-testid="table-harness" style={FRAME}>
      <TableRowsView
        onBack={onBack}
        target={{ connectionId: "analytics", schema: "public", table }}
      />
    </div>
  );
  const screen = page.getByTestId("table-harness");
  const grid = screen.getByRole("grid", { name: `Rows of ${table}` });
  return { calls, grid, onBack, screen };
};

type Setup = ReturnType<typeof setup>;

const ready = async (options?: SetupOptions): Promise<Setup> => {
  const view = setup(options);
  await expect.element(view.grid).toHaveFocus();
  return view;
};

const activeCell = ({ grid }: Setup): Element => {
  const id = grid.element().getAttribute("aria-activedescendant") ?? "";
  const cell = document.querySelector(`#${CSS.escape(id)}`);
  if (!cell) {
    throw new Error("no active cell");
  }
  return cell;
};

const sentChanges = ({ calls }: Setup): RowChange[] | undefined =>
  calls.prepareRowChanges.mock.lastCall?.[0].changes;

const status = ({ screen }: Setup, text: string | RegExp) =>
  expect.element(screen.getByText(text, { exact: true })).toBeVisible();

describe("table rows", () => {
  it("shows a page of rows with the cursor on the first cell", async () => {
    const view = await ready();
    await status(view, "Rows 1–100, more below");
    expect(activeCell(view).textContent).toBe("1");
    expect(view.grid.getByRole("row").elements()).toHaveLength(101);
    await expect
      .element(view.grid.getByRole("columnheader", { name: "key id" }))
      .toBeVisible();
    expect(
      view.grid
        .getByRole("row")
        .nth(1)
        .element()
        .outerHTML.replaceAll(/_r_\w+_/g, "id")
    ).toMatchSnapshot();
  });

  it("moves with the arrows and keeps the cell in view", async () => {
    const view = await ready();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowDown}");
    expect(activeCell(view).textContent).toBe("pending");
    await userEvent.keyboard("{Meta>}{ArrowDown}{/Meta}");
    const { bottom } = activeCell(view).getBoundingClientRect();
    const footer = view.screen
      .getByText("Rows 1–100, more below")
      .element()
      .getBoundingClientRect();
    expect(bottom).toBeLessThanOrEqual(footer.top);
    await userEvent.keyboard("{Meta>}{ArrowUp}{/Meta}");
    const head = view.grid
      .getByRole("columnheader")
      .first()
      .element()
      .getBoundingClientRect();
    expect(activeCell(view).getBoundingClientRect().top).toBeGreaterThanOrEqual(
      Math.floor(head.bottom) - 1
    );
  });

  it("pages forward and back", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}]{/Meta}");
    await status(view, "Rows 101–200, more below");
    await userEvent.keyboard("{Meta>}]{/Meta}");
    await status(view, "Rows 201–230");
    await userEvent.keyboard("{Meta>}[[{/Meta}");
    await status(view, "Rows 101–200, more below");
    expect(view.calls.openTable.mock.lastCall?.[0].offset).toBe(100);
  });

  it("filters on ↵ and clears the filter with Esc", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}f{/Meta}");
    const filter = view.screen.getByRole("textbox", { name: "Filter rows" });
    await expect.element(filter).toHaveFocus();
    await userEvent.keyboard("status = paid{Enter}");
    await status(view, "Rows 1–77");
    await expect.element(view.grid).toHaveFocus();
    await userEvent.keyboard("{Meta>}f{/Meta}{Escape}");
    await status(view, "Rows 1–100, more below");
    await expect.element(filter).toHaveValue("");
    expect(view.onBack).not.toHaveBeenCalled();
  });

  it("says when nothing matches", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}f{/Meta}nope{Enter}");
    await status(view, "No rows match “nope”.");
    await status(view, "No rows");
    await userEvent.keyboard("{ArrowDown}x{Enter}");
    expect(
      view.screen.getByRole("textbox", { name: /^Edit/ }).query()
    ).toBeNull();
  });

  it("offers another try when the rows cannot load", async () => {
    const openTable = vi
      .fn(rowsStub(() => true).openTable)
      .mockImplementationOnce(() => {
        throw new DbError("TIMEOUT", "The server took too long.");
      });
    const view = setup({ openTable });
    await status(view, "The server took too long.");
    await view.screen.getByRole("button", { name: "Try again" }).click();
    await status(view, "Rows 1–100, more below");
    expect(openTable).toHaveBeenCalledTimes(2);
  });
});

describe("editing rows", () => {
  it("reviews and saves an edited cell", async () => {
    const view = await ready();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{Enter}");
    const field = view.screen.getByRole("textbox", { name: "Edit status" });
    await expect.element(field).toHaveValue("paid");
    await userEvent.keyboard("shipped{Enter}");
    await status(view, "1 unsaved change");
    await expect.element(view.grid).toHaveFocus();
    expect(activeCell(view).textContent).toBe("pending");

    await userEvent.keyboard("{Meta>}s{/Meta}");
    const sheet = view.screen.getByRole("alertdialog");
    await expect.element(sheet).toBeVisible();
    await expect.element(sheet.getByText("id 1 · was paid")).toBeVisible();
    await wait(CONFIRM_ENABLE_MS + 50);
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    await status(view, "1 row changed");
    await expect.element(sheet).not.toBeInTheDocument();
    await expect.element(view.grid).toHaveFocus();
    expect(sentChanges(view)).toStrictEqual([
      { kind: "update", rowIndex: 0, values: { status: "shipped" } },
    ]);
  });

  it("types over a cell and moves on with Tab", async () => {
    const view = await ready();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}x{Tab}");
    expect(activeCell(view).textContent).toBe("12.50");
    await userEvent.keyboard("9{Shift>}{Tab}{/Shift}");
    expect(activeCell(view).textContent).toBe("x");
    await status(view, "1 unsaved change");
  });

  it("keeps a cell when Esc leaves it", async () => {
    const view = await ready();
    await userEvent.keyboard("{ArrowRight}77{Escape}");
    expect(activeCell(view).textContent).toBe("1");
    await status(view, "Rows 1–100, more below");
    expect(view.onBack).not.toHaveBeenCalled();
  });

  it("keeps what was typed when another cell is clicked", async () => {
    const view = await ready();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}held");
    const firstRow = view.grid.getByRole("row").nth(1);
    await firstRow.getByRole("gridcell").nth(1).click();
    await status(view, "1 unsaved change");
    await expect.element(firstRow.getByText("held")).toBeVisible();
    await expect
      .element(firstRow.getByRole("gridcell").nth(1))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(view.grid).toHaveFocus();
  });

  it("opens a cell on double-click", async () => {
    const view = await ready();
    await view.grid.getByText("pending").first().dblClick();
    await expect
      .element(view.screen.getByRole("textbox", { name: "Edit status" }))
      .toHaveValue("pending");
  });

  it("adds, deletes and undoes rows before one save", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}{Backspace}{/Meta}");
    await expect
      .element(view.grid.getByText("Will be deleted"))
      .toBeInTheDocument();
    await userEvent.keyboard("{Meta>}n{/Meta}");
    await status(view, "2 unsaved changes");
    expect(activeCell(view).textContent).toBe("default");
    await userEvent.keyboard("{ArrowRight}5{Enter}{Meta>}s{/Meta}");
    await expect.element(view.screen.getByRole("alertdialog")).toBeVisible();
    expect(sentChanges(view)).toStrictEqual([
      { kind: "delete", rowIndex: 0 },
      { kind: "insert", values: { customer_id: "5" } },
    ]);
    await userEvent.keyboard("{Escape}");
    await expect.element(view.grid).toHaveFocus();
    await userEvent.keyboard("{Meta>}zzz{/Meta}");
    await status(view, "Rows 1–100, more below");
  });

  it("sets NULL only where the column takes it", async () => {
    const view = await ready({ table: "customers" });
    await userEvent.keyboard("{ArrowRight}{Backspace}");
    await status(view, "email can't be NULL.");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{Backspace}");
    await status(view, "1 unsaved change");
    expect(activeCell(view).textContent).toBe("NULL");
  });

  it("asks once to allow changes on the connection", async () => {
    const view = await ready({ allowed: false });
    await userEvent.keyboard("{ArrowRight}{Enter}");
    await expect
      .element(view.screen.getByRole("textbox", { name: "Edit customer_id" }))
      .toBeVisible();
    await userEvent.keyboard("{Escape}{ArrowRight}{Enter}");
    await expect
      .element(view.screen.getByRole("textbox", { name: "Edit status" }))
      .toBeVisible();
    expect(view.calls.setWriteActionsAllowed).toHaveBeenCalledOnce();
  });

  it("stays read only when changes are declined", async () => {
    const view = await ready({ allowed: false, grant: false });
    await userEvent.keyboard("{Enter}");
    await status(view, "Changes stay off for this connection.");
    expect(
      view.screen.getByRole("textbox", { name: /^Edit/ }).query()
    ).toBeNull();
  });

  it("opens a view read only", async () => {
    const view = await ready({ table: "active_subscriptions" });
    await status(view, "Rows 1–100, more below · read only");
    await userEvent.keyboard("x");
    await expect
      .element(view.screen.getByText("Rows of a view can't be edited."))
      .toBeVisible();
  });

  it("explains a table that cannot be edited", async () => {
    const tables = rowsStub(() => true);
    const reason = "orders has no primary key.";
    const view = await ready({
      openTable: (request) => ({
        ...tables.openTable(request),
        editing: { reason, state: "unavailable" },
      }),
    });
    await status(view, "Rows 1–100, more below · read only");
    await userEvent.keyboard("x");
    await status(view, reason);
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await expect.element(view.screen.getByText("Copy Value")).toBeVisible();
    expect(view.screen.getByText("Delete Row").query()).toBeNull();
  });
});

describe("leaving the table", () => {
  it("goes back at once when nothing changed", async () => {
    const view = await ready();
    await userEvent.keyboard("{Escape}");
    expect(view.onBack).toHaveBeenCalledOnce();
  });

  it("asks before it drops unsaved changes", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}{Backspace}{/Meta}{Escape}");
    await status(view, "1 unsaved change. Press Esc again to discard.");
    expect(view.onBack).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(view.onBack).toHaveBeenCalledOnce();
  });

  it("reloads over unsaved changes only on the second press", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}{Backspace}r{/Meta}");
    await status(view, "1 unsaved change. Press ⌘R again to discard.");
    expect(view.calls.openTable).toHaveBeenCalledOnce();
    await userEvent.keyboard("{Meta>}r{/Meta}");
    await status(view, "Rows 1–100, more below");
    expect(view.calls.openTable).toHaveBeenCalledTimes(2);
  });

  it("holds paging until changes are saved or undone", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}{Backspace}]{/Meta}");
    await status(view, "Save or undo your changes first.");
    expect(view.calls.openTable).toHaveBeenCalledOnce();
  });
});

describe("table actions menu", () => {
  it("runs an action on the cell and hands focus back", async () => {
    const view = await ready();
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await view.screen.getByText("Delete Row").click();
    await status(view, "1 unsaved change");
    await expect.element(view.grid).toHaveFocus();
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await expect.element(view.screen.getByText("Keep Row")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(view.grid).toHaveFocus();
    expect(view.onBack).not.toHaveBeenCalled();
  });
});

describe("table rows on Windows", () => {
  it("deletes a row with Ctrl+Shift+X and saves with Ctrl+S", async () => {
    setPlatform("windows");
    const view = await ready();
    await expect
      .element(view.screen.getByLabelText("Ctrl F", { exact: true }))
      .toBeVisible();
    await userEvent.keyboard("{Control>}x{/Control}");
    await status(view, "Rows 1–100, more below");
    await userEvent.keyboard("{Control>}{Shift>}X{/Shift}{/Control}");
    await status(view, "1 unsaved change");
    await userEvent.keyboard("{Enter}");
    await status(
      view,
      "This row will be deleted. Press Ctrl+Shift+X to keep it."
    );
    await expect
      .element(view.screen.getByLabelText("Ctrl S", { exact: true }))
      .toBeVisible();
    await userEvent.keyboard("{Control>}s{/Control}");
    await expect
      .element(view.screen.getByRole("alertdialog"))
      .toHaveTextContent("Run writeCtrlEnter");
    await wait(CONFIRM_ENABLE_MS + 50);
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect
      .element(view.screen.getByRole("alertdialog"))
      .not.toBeInTheDocument();
    expect(sentChanges(view)).toHaveLength(1);
  });
});
