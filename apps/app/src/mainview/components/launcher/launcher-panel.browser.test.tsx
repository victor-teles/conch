import type { OpenTableRequest } from "@conch/rpc";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { AppProviders } from "@/components/app-providers";
import { demoSchemaPeek } from "@/lib/browser-schema-stub";
import { createTableEmulator } from "@/lib/browser-table-stub";
import { sqlPreview } from "@/test/action-fixtures";
import { makeConnection } from "@/test/connection-fixture";
import { emitIpcMessage } from "@/test/ipc-mock";
import { mockLauncherIpc } from "@/test/launcher-ipc";
import {
  makeActivity,
  makeAuditEntry,
  makeMcpSettings,
} from "@/test/mcp-fixtures";
import { wait } from "@/test/wait";
import { makeKpiWidget, makeWatch } from "@/test/watch-fixtures";

import { LauncherPanel } from "./launcher-panel";

const reduced = vi.hoisted(() => ({ value: false }));

vi.mock(import("motion/react"), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useReducedMotion: () => reduced.value };
});

const hideLauncher = vi.fn();
const resizeLauncher = vi.fn();

const renderLauncher = () =>
  render(
    <AppProviders>
      <LauncherPanel />
    </AppProviders>
  );

const opacityOf = (element: HTMLElement | null) =>
  element ? getComputedStyle(element).opacity : "";

const sampleMidwayOpacities = (element: HTMLElement | null) => {
  const midway = new Set<string>();
  let sampling = true;
  const sample = () => {
    const opacity = opacityOf(element);
    if (opacity !== "0" && opacity !== "1") {
      midway.add(opacity);
    }
    if (sampling) {
      requestAnimationFrame(sample);
    }
  };
  sample();
  return () => {
    sampling = false;
    return [...midway];
  };
};

const presenceOf = (screen: ReturnType<typeof render>) =>
  screen.container.querySelector<HTMLElement>("[data-presence]")?.dataset
    .presence;

describe("launcherPanel", () => {
  beforeEach(() => {
    reduced.value = false;
    hideLauncher.mockReset();
    resizeLauncher.mockReset();
    mockLauncherIpc({
      handlers: {
        hideLauncher: () => hideLauncher(),
        resizeLauncher: (payload) => resizeLauncher(payload),
      },
    });
  });

  it("summons on mount with the search field ready", async () => {
    const screen = renderLauncher();

    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toHaveFocus();
    expect(presenceOf(screen)).toBe("shown");
  });

  it("asks bun to size the window to the panel", async () => {
    renderLauncher();

    await expect
      .poll(() => resizeLauncher.mock.calls.length)
      .toBeGreaterThan(0);
    const [{ height }] = resizeLauncher.mock.lastCall as [{ height: number }];
    expect(height).toBeGreaterThan(64);
  });

  it("clears the query before it dismisses", async () => {
    const screen = renderLauncher();
    const input = screen.getByRole("combobox", { name: "Search commands" });
    await input.fill("hid");

    await userEvent.keyboard("{Escape}");
    await expect.element(input).toHaveValue("");
    expect(presenceOf(screen)).toBe("shown");

    await userEvent.keyboard("{Escape}");
    await expect.poll(() => presenceOf(screen)).toBe("hidden");
    await expect.poll(() => hideLauncher.mock.calls.length).toBe(1);
  });

  it("pushes settings and pops back with Escape", async () => {
    const screen = renderLauncher();
    await screen.getByRole("combobox", { name: "Search commands" }).click();

    await userEvent.keyboard("{Meta>},{/Meta}");
    await expect
      .element(screen.getByRole("heading", { name: "Settings" }))
      .toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();
    expect(hideLauncher).not.toHaveBeenCalled();
  });

  it.each([
    ["full motion", false],
    ["reduced motion", true],
  ])(
    "pushes History with ⌘Y and pops back with Escape (%s)",
    async (_label, isReduced) => {
      reduced.value = isReduced;
      const screen = renderLauncher();
      await screen.getByRole("combobox", { name: "Search commands" }).click();

      await userEvent.keyboard("{Meta>}y{/Meta}");
      const search = screen.getByRole("combobox", { name: "Search history" });
      await expect.element(search).toHaveFocus();
      await expect.element(screen.getByText("No asks yet.")).toBeVisible();

      await userEvent.keyboard("{Escape}");
      await expect
        .element(screen.getByRole("combobox", { name: "Search commands" }))
        .toBeVisible();
      await expect.element(search).not.toBeInTheDocument();
    }
  );

  it("walks settings → Agents (MCP) → activity and back", async () => {
    mockLauncherIpc({
      handlers: {
        getMcpSettings: () =>
          makeMcpSettings({ enabled: true, listening: true }),
        listMcpAudit: () => [makeAuditEntry()],
      },
    });
    const screen = renderLauncher();

    emitIpcMessage("launcherNavigate", { view: "settings" });
    await screen.getByRole("button", { name: "Open Agents (MCP)" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Agents (MCP)" }))
      .toBeVisible();
    await screen.getByRole("button", { name: "Open agent activity" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Agent activity" }))
      .toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("heading", { name: "Agents (MCP)" }))
      .toBeVisible();
  });

  it("shows agent activity in the root footer instead of the connection", async () => {
    const screen = renderLauncher();
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();

    emitIpcMessage("mcpActivity", { active: [makeActivity()] });

    await expect
      .element(screen.getByText("Claude Code is asking analytics"))
      .toBeVisible();
    expect(screen.getByText("No connection").query()).toBeNull();
  });

  it("follows navigate messages from the tray and menu", async () => {
    const screen = renderLauncher();

    emitIpcMessage("launcherNavigate", { view: "settings" });
    await expect
      .element(screen.getByRole("heading", { name: "Settings" }))
      .toBeVisible();

    emitIpcMessage("launcherNavigate", { view: "root" });
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();
  });

  it("runs a staged app action, and keeps its confirm sheet over later stages", async () => {
    mockLauncherIpc({
      handlers: {
        discardActionToken: () => null,
        hideLauncher: () => hideLauncher(),
        prepareMiniAppAction: () => sqlPreview(),
        resizeLauncher: (payload) => resizeLauncher(payload),
      },
    });
    const screen = renderLauncher();
    const request = {
      actionId: "refund",
      appId: "app-desk",
      context: { rowIndex: 0, runId: "r", values: {} },
    };
    emitIpcMessage("launcherNavigate", {
      view: { kind: "mini-app-action", request },
    });
    const sheet = screen.getByRole("alertdialog", { name: "Mark reviewed" });
    await expect.element(sheet).toBeVisible();
    emitIpcMessage("launcherNavigate", { view: "settings" });
    await wait(150);
    expect(
      screen.getByRole("heading", { name: "Settings" }).query()
    ).toBeNull();
    await expect.element(sheet).toBeVisible();
  });

  it("opens the watched widgets from the tray and goes on to a watch", async () => {
    mockLauncherIpc({
      handlers: {
        hideLauncher: () => hideLauncher(),
        listWatches: () => [makeWatch()],
        listWidgets: () => [makeKpiWidget()],
        resizeLauncher: (payload) => resizeLauncher(payload),
      },
    });
    const screen = renderLauncher();

    emitIpcMessage("launcherNavigate", { view: "watches" });
    await expect
      .element(screen.getByRole("heading", { name: "Watching" }))
      .toBeVisible();
    await screen.getByRole("option", { name: /MRR/u }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Watch MRR" }))
      .toBeVisible();
  });

  it("reverses a dismissal when toggled again mid-flight", async () => {
    const screen = renderLauncher();
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();

    emitIpcMessage("launcherToggle");
    emitIpcMessage("launcherToggle");

    await expect.poll(() => presenceOf(screen)).toBe("shown");
    await wait(400);
    expect(hideLauncher).not.toHaveBeenCalled();
  });

  it("dismisses on blur and hides once the exit settles", async () => {
    const screen = renderLauncher();
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();

    emitIpcMessage("launcherDismiss");

    await expect.poll(() => hideLauncher.mock.calls.length).toBe(1);
    expect(presenceOf(screen)).toBe("hidden");
  });

  it("hides immediately under reduced motion", async () => {
    reduced.value = true;
    const screen = renderLauncher();
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();

    const panel =
      screen.container.querySelector<HTMLElement>("[data-presence]");
    await expect.poll(() => opacityOf(panel)).toBe("1");
    const stopSampling = sampleMidwayOpacities(panel);

    emitIpcMessage("launcherDismiss");
    await expect.poll(() => hideLauncher.mock.calls.length).toBe(1);

    expect(stopSampling()).toStrictEqual([]);
  });

  it("fits the panel inside the window room bun reports", async () => {
    const screen = renderLauncher();
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();

    emitIpcMessage("launcherShown", { clipboard: null, maxHeight: 420 });

    await expect
      .poll(
        () =>
          screen.container.querySelector<HTMLElement>("[data-presence]")?.style
            .maxHeight
      )
      .toBe("380px");
  });

  it("refocuses the field and resets after a long absence", async () => {
    const screen = renderLauncher();
    const input = screen.getByRole("combobox", { name: "Search commands" });
    await input.fill("hid");

    emitIpcMessage("launcherDismiss");
    await expect.poll(() => hideLauncher.mock.calls.length).toBe(1);

    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
    emitIpcMessage("launcherShown");

    await expect.element(input).toHaveValue("");
    await expect.element(input).toHaveFocus();
    vi.restoreAllMocks();
  });

  it("keeps a recent query and selects it when summoned again", async () => {
    const screen = renderLauncher();
    const input = screen.getByRole("combobox", { name: "Search commands" });
    await input.fill("hid");

    emitIpcMessage("launcherDismiss");
    await expect.poll(() => hideLauncher.mock.calls.length).toBe(1);
    emitIpcMessage("launcherShown");

    await expect.element(input).toHaveValue("hid");
    await expect.element(input).toHaveFocus();
    const field = input.element() as HTMLInputElement;
    expect([field.selectionStart, field.selectionEnd]).toStrictEqual([0, 3]);
  });

  it("keeps a table with unsaved changes until they are dropped", async () => {
    const tables = createTableEmulator({
      connectionName: () => ({ environment: null, name: "analytics" }),
      isAllowed: () => true,
    });
    const store = mockLauncherIpc({
      connections: [makeConnection({ id: "analytics", name: "analytics" })],
      handlers: {
        hideLauncher: () => hideLauncher(),
        openTable: (payload) => tables.openTable(payload as OpenTableRequest),
        peekSchema: demoSchemaPeek,
        resizeLauncher: (payload) => resizeLauncher(payload),
      },
    });
    store.active = { connectionId: "analytics", database: null };
    const screen = renderLauncher();
    await screen
      .getByRole("combobox", { name: "Search commands" })
      .fill("#orders");
    await expect
      .element(screen.getByRole("option", { name: /orders/ }))
      .toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    const grid = screen.getByRole("grid", { name: "Rows of orders" });
    await expect.element(grid).toHaveFocus();
    await userEvent.keyboard("{Meta>}{Backspace}{/Meta}");
    await expect.element(screen.getByText("1 unsaved change")).toBeVisible();

    emitIpcMessage("launcherNavigate", { view: "settings" });
    await expect
      .element(screen.getByText(/Press Esc again to discard/))
      .toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Settings" }).query()
    ).toBeNull();

    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();
    emitIpcMessage("launcherNavigate", { view: "settings" });
    await expect
      .element(screen.getByRole("heading", { name: "Settings" }))
      .toBeVisible();
  });

  it("adds a connection in the editor and selects it back at root", async () => {
    const screen = renderLauncher();
    const input = screen.getByRole("combobox", { name: "Search commands" });
    await expect.element(screen.getByText("No databases yet")).toBeVisible();
    await input.click();
    await userEvent.keyboard("{Enter}");

    await expect
      .element(screen.getByRole("heading", { name: "New Connection" }))
      .toBeVisible();
    await screen.getByLabelText("Connection name").fill("warehouse");
    await screen.getByLabelText("Database", { exact: true }).fill("events");
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");

    await expect.element(screen.getByText("Saved")).toBeVisible();
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toHaveAttribute(
        "aria-activedescendant",
        expect.stringContaining("launcher-option-")
      );
    await expect
      .element(screen.getByRole("option", { name: /warehouse/ }))
      .toHaveAttribute("aria-selected", "true");
  });

  it("pops the editor with Escape", async () => {
    const screen = renderLauncher();
    await expect.element(screen.getByText("No databases yet")).toBeVisible();
    await screen.getByRole("combobox", { name: "Search commands" }).click();
    await userEvent.keyboard("{Enter}");
    await expect
      .element(screen.getByRole("heading", { name: "New Connection" }))
      .toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("combobox", { name: "Search commands" }))
      .toBeVisible();
    expect(hideLauncher).not.toHaveBeenCalled();
  });
});
