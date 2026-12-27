import { SAMPLE_CONNECTION_ID } from "@conch/rpc";
import { useRef, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import type { ParamValues } from "@/lib/ipc";

import { optionId } from "@/components/launcher/launcher-row";
import { makeConnection } from "@/test/connection-fixture";
import { mockLauncherIpc, renderWithConnections } from "@/test/launcher-ipc";
import { swapsSettled } from "@/test/wait";

import { resetFirstRunReveal } from "./first-run-note";
import { RootView } from "./root-view";

const NO_ASK = {
  editSql: vi.fn(),
  reopen: null,
  start: vi.fn(),
  startSql: vi.fn(),
};

const reduced = vi.hoisted(() => ({ value: false }));

vi.mock(import("motion/react"), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useReducedMotion: () => reduced.value };
});

interface HarnessProps {
  initialQuery?: string;
  onOpenSettings?: () => void;
  onOpenHistory?: () => void;
  onDismiss?: () => void;
  onEditConnection?: (id: string | null) => void;
  onRunWidget?: (widgetId: string, values: ParamValues) => void;
}

function Harness({
  initialQuery = "",
  onOpenSettings = vi.fn(),
  onOpenHistory = vi.fn(),
  onDismiss = vi.fn(),
  onEditConnection = vi.fn(),
  onRunWidget = vi.fn(),
}: HarnessProps) {
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <RootView
      ask={NO_ASK}
      inputRef={inputRef}
      lookup={{ offer: null, start: vi.fn() }}
      navigate={{
        addToBoard: vi.fn(),
        buildApp: vi.fn(),
        changeApp: vi.fn(),
        dismiss: onDismiss,
        editConnection: onEditConnection,
        newBoard: vi.fn(),
        newSourceWidget: vi.fn(),
        openActivity: vi.fn(),
        openApp: vi.fn(),
        openBoard: vi.fn(),
        openEditor: vi.fn(),
        openHistory: onOpenHistory,
        openImport: vi.fn(),
        openSettings: onOpenSettings,
        openTable: vi.fn(),
        openThemes: vi.fn(),
        renameApp: vi.fn(),
        renameBoard: vi.fn(),
        runWidget: onRunWidget,
        watchWidget: vi.fn(),
      }}
      onQueryChange={setQuery}
      query={query}
    />
  );
}

const analytics = makeConnection({
  environment: "prod",
  id: "analytics",
  name: "analytics",
});
const scratch = makeConnection({
  database: "/tmp/scratch.duckdb",
  emoji: "🧪",
  id: "scratch",
  lastConnectedAt: "2026-11-10T00:00:00.000Z",
  name: "scratch",
  type: "duckdb",
});

const renderRoot = (props: HarnessProps = {}) =>
  renderWithConnections(<Harness {...props} />);

type Screen = ReturnType<typeof renderRoot>;

const combobox = (screen: Screen) =>
  screen.getByRole("combobox", { name: "Search commands" });

const option = (screen: Screen, name: RegExp) =>
  screen.getByRole("option", { name });

const resultRows = (screen: Screen) =>
  screen.getByRole("group", { name: /^Results/ }).getByRole("option");

const rootBody = (): HTMLElement => {
  const body = document
    .querySelector("#launcher-root-list")
    ?.closest<HTMLElement>('[style*="min-height"]');
  if (!body) {
    throw new Error("missing root body");
  }
  return body;
};

const resetMotion = () => {
  reduced.value = false;
  resetFirstRunReveal();
};

describe("rootView without connections", () => {
  beforeEach(resetMotion);

  it("leads with a first-run note and Add Connection selected", async () => {
    mockLauncherIpc();
    const screen = renderRoot();

    await expect.element(screen.getByText("No databases yet")).toBeVisible();
    await expect
      .element(combobox(screen))
      .toHaveAttribute("aria-activedescendant", optionId("add-connection"));
    expect(screen.container).toMatchSnapshot();
  });

  it("adds the sample database, activates it and stops offering it", async () => {
    const sample = makeConnection({
      database: "/tmp/store.sqlite",
      id: "sample-store",
      name: "Sample Store",
      type: "sqlite",
    });
    const addSampleDatabase = vi.fn(() => sample);
    const store = mockLauncherIpc({ handlers: { addSampleDatabase } });
    const screen = renderRoot();

    await option(screen, /Try the Sample Database/).click();

    await expect.element(option(screen, /^Sample Store/)).toBeVisible();
    await expect
      .element(screen.getByText("Sample Store is ready"))
      .toBeVisible();
    expect(addSampleDatabase).toHaveBeenCalledOnce();
    expect(store.active).toStrictEqual({
      connectionId: "sample-store",
      database: "/tmp/store.sqlite",
    });
    await expect
      .poll(() => option(screen, /Try the Sample Database/).query())
      .toBeNull();
    expect(screen.getByText("No databases yet").query()).toBeNull();
  });

  it("says so when the sample database cannot be added", async () => {
    mockLauncherIpc({
      handlers: {
        addSampleDatabase: vi.fn().mockRejectedValue(new Error("disk full")),
      },
    });
    const screen = renderRoot();

    await option(screen, /Try the Sample Database/).click();

    await expect.element(screen.getByText("disk full")).toBeVisible();
    await expect
      .element(option(screen, /Try the Sample Database/))
      .toBeVisible();
  });

  it("opens the feedback page and gets out of the way", async () => {
    const sendFeedback = vi.fn(() => null);
    mockLauncherIpc({ handlers: { sendFeedback } });
    const onDismiss = vi.fn();
    const screen = renderRoot({ initialQuery: "bug", onDismiss });

    await option(screen, /Send Feedback/).click();

    await expect.poll(() => onDismiss.mock.calls.length).toBe(1);
    expect(sendFeedback).toHaveBeenCalledOnce();
  });

  it("reveals the log in Finder and gets out of the way", async () => {
    const revealLog = vi.fn(() => null);
    mockLauncherIpc({ handlers: { revealLog } });
    const onDismiss = vi.fn();
    const screen = renderRoot({ initialQuery: "log", onDismiss });

    await option(screen, /Reveal Log/).click();

    await expect.poll(() => onDismiss.mock.calls.length).toBe(1);
    expect(revealLog).toHaveBeenCalledOnce();
  });

  it("stays open and says so when the feedback page cannot open", async () => {
    mockLauncherIpc({
      handlers: {
        sendFeedback: vi.fn().mockRejectedValue(new Error("no browser")),
      },
    });
    const onDismiss = vi.fn();
    const screen = renderRoot({ initialQuery: "feedback", onDismiss });

    await option(screen, /Send Feedback/).click();

    await expect.element(screen.getByText("no browser")).toBeVisible();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("opens History with ⌘Y and loads only the recents it shows", async () => {
    const listRecentAsks = vi.fn(() => []);
    mockLauncherIpc({ handlers: { listRecentAsks } });
    const onOpenHistory = vi.fn();
    const screen = renderRoot({ onOpenHistory });
    await expect.element(screen.getByText("No databases yet")).toBeVisible();
    expect(listRecentAsks).toHaveBeenCalledWith({ limit: 5 });

    await combobox(screen).click();
    await userEvent.keyboard("{Meta>}y{/Meta}");
    expect(onOpenHistory).toHaveBeenCalledOnce();
  });

  it("lists Search History among the commands", async () => {
    mockLauncherIpc();
    const onOpenHistory = vi.fn();
    const screen = renderRoot({ initialQuery: "past", onOpenHistory });
    const history = option(screen, /Search History.*Every question/);
    await expect.element(history).toBeVisible();
    await history.click();
    expect(onOpenHistory).toHaveBeenCalledOnce();
  });

  it("opens the editor for a new connection", async () => {
    mockLauncherIpc();
    const onEditConnection = vi.fn();
    const screen = renderRoot({ onEditConnection });
    await expect.element(screen.getByText("No databases yet")).toBeVisible();

    await combobox(screen).click();
    await userEvent.keyboard("{Enter}");
    expect(onEditConnection).toHaveBeenCalledWith(null);
  });

  it("offers AI setup when free text matches nothing and no key is set", async () => {
    mockLauncherIpc();
    const onOpenSettings = vi.fn();
    const screen = renderRoot({
      initialQuery: "revenue by month",
      onOpenSettings,
    });

    const setup = option(screen, /Set up an AI provider/);
    await expect.element(setup).toHaveAttribute("aria-selected", "true");
    await combobox(screen).click();
    await userEvent.keyboard("{Enter}");
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it("asks the sample database's own questions before a provider is set up", async () => {
    const sample = makeConnection({
      id: SAMPLE_CONNECTION_ID,
      name: "Sample Store",
      type: "sqlite",
    });
    const store = mockLauncherIpc({
      connections: [sample],
      handlers: { getAiSettings: () => null },
    });
    store.active = { connectionId: sample.id, database: null };
    const screen = renderRoot();

    await expect
      .element(
        screen
          .getByRole("group", { name: /^Try asking/ })
          .getByRole("option", { name: /Orders by status/ })
      )
      .toBeVisible();

    await combobox(screen).fill("top 10 customers by total spent");
    await expect
      .element(screen.getByRole("group", { name: /^Ask/ }))
      .toHaveTextContent("Ask Sample Store");

    await combobox(screen).fill("customers by country");
    await expect.element(option(screen, /AI provider/)).toBeVisible();
  });

  it("still offers Search History when nothing matches", async () => {
    mockLauncherIpc({
      handlers: {
        getAiSettings: () => ({
          baseUrl: null,
          hasKey: true,
          keyHint: null,
          model: null,
          provider: "anthropic",
        }),
      },
    });
    const onOpenHistory = vi.fn();
    const screen = renderRoot({ initialQuery: "zzz", onOpenHistory });

    await expect
      .element(screen.getByRole("group", { name: "Use “zzz” with…" }))
      .toBeVisible();
    expect(screen.getByRole("group", { name: /^Results/ }).query()).toBeNull();
    await option(screen, /Search History/).click();
    expect(onOpenHistory).toHaveBeenCalledWith("zzz");
  });
});

describe("rootView load states", () => {
  beforeEach(resetMotion);

  it("shows placeholder rows while connections load", async () => {
    const pending = Promise.withResolvers<unknown>();
    mockLauncherIpc({ handlers: { getConnections: () => pending.promise } });
    const screen = renderRoot();

    await expect
      .element(screen.getByRole("status", { name: "Loading connections" }))
      .toBeVisible();
    expect(screen.container).toMatchSnapshot();
    pending.resolve([]);
  });

  it("reports a load failure and retries", async () => {
    const getConnections = vi
      .fn()
      .mockRejectedValueOnce(new Error("Decryption failed"))
      .mockResolvedValueOnce([analytics]);
    mockLauncherIpc({ handlers: { getConnections: () => getConnections() } });
    const screen = renderRoot();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Decryption failed");
    expect(screen.container).toMatchSnapshot();

    await screen.getByRole("button", { name: "Retry" }).click();
    await expect.element(option(screen, /analytics/)).toBeVisible();
  });
});

describe("rootView with connections", () => {
  beforeEach(resetMotion);

  it("lists connections first, most recent first, with their details", async () => {
    mockLauncherIpc({ connections: [analytics, scratch] });
    const screen = renderRoot();

    await expect.element(option(screen, /scratch/)).toBeVisible();
    const names = screen
      .getByRole("option")
      .all()
      .map((row) => row.element().id);
    expect(names.slice(0, 2)).toStrictEqual([
      optionId("scratch"),
      optionId("analytics"),
    ]);
    await expect
      .element(screen.getByText("DuckDB · scratch.duckdb"))
      .toBeVisible();
    await expect.element(screen.getByText("prod")).toBeVisible();
    await expect
      .element(screen.getByText("Connect", { exact: true }))
      .toBeVisible();
    await expect.element(screen.getByText("Actions")).toBeVisible();
    await expect.poll(() => swapsSettled(screen.container)).toBe(true);
    expect(screen.container).toMatchSnapshot();
  });

  it("filters connections and commands together", async () => {
    mockLauncherIpc({ connections: [analytics, scratch] });
    const screen = renderRoot();
    await expect.element(option(screen, /scratch/)).toBeVisible();

    await combobox(screen).fill("duck");
    await expect.poll(() => resultRows(screen).all().length).toBe(1);
    await expect
      .element(option(screen, /scratch/))
      .toHaveAttribute("aria-selected", "true");
  });

  it("keeps its height while a query narrows the results", async () => {
    mockLauncherIpc({ connections: [analytics, scratch] });
    const screen = renderRoot();
    await expect.element(option(screen, /scratch/)).toBeVisible();
    const body = rootBody();
    const resting = body.offsetHeight;

    await combobox(screen).fill("duck");
    await expect.poll(() => resultRows(screen).all().length).toBe(1);
    expect(body.offsetHeight).toBe(resting);

    await combobox(screen).fill("");
    await expect.poll(() => body.style.minHeight).toBe("0px");
  });

  it("offers the SQL and table prefixes only while the field is empty", async () => {
    mockLauncherIpc({ connections: [analytics] });
    const screen = renderRoot();
    const sql = screen.getByRole("button", { name: "SQL mode (type >)" });
    await expect.element(sql).toBeVisible();

    await sql.click();
    await expect.element(combobox(screen)).toHaveValue("> ");
    await expect.element(combobox(screen)).toHaveFocus();
    await expect
      .element(screen.getByText("SQL", { exact: true }))
      .toBeVisible();
    await expect
      .poll(() => screen.getByRole("button", { name: /mode \(type/ }).query())
      .toBeNull();

    await combobox(screen).fill("");
    await expect
      .element(screen.getByRole("button", { name: "Tables mode (type #)" }))
      .toBeVisible();
  });

  it("moves the selection with the arrow keys and wraps", async () => {
    mockLauncherIpc({ connections: [analytics] });
    const screen = renderRoot();
    await expect.element(option(screen, /analytics/)).toBeVisible();
    await combobox(screen).click();

    await userEvent.keyboard("{ArrowDown}");
    await expect
      .element(combobox(screen))
      .toHaveAttribute("aria-activedescendant", optionId("add-connection"));
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    await expect
      .element(combobox(screen))
      .toHaveAttribute("aria-activedescendant", optionId("hide"));
  });

  it("runs commands from the run button", async () => {
    mockLauncherIpc();
    const onDismiss = vi.fn();
    const screen = renderRoot({ onDismiss });
    await expect.element(screen.getByText("No databases yet")).toBeVisible();
    await combobox(screen).click();

    await userEvent.keyboard("{ArrowUp}");
    await screen.getByRole("button", { name: "Run" }).click();
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

describe.each([
  ["full motion", false],
  ["reduced motion", true],
])("activating a connection with %s", (_label, isReduced) => {
  beforeEach(resetMotion);

  it("connects, remembers the choice and hands the name to the input chip", async () => {
    reduced.value = isReduced;
    const connect = vi.fn();
    const store = mockLauncherIpc({
      connections: [analytics],
      handlers: { connectToDatabase: (payload) => connect(payload) },
    });
    const screen = renderRoot();
    await expect.element(option(screen, /analytics/)).toBeVisible();
    await combobox(screen).click();

    await userEvent.keyboard("{Enter}");

    await expect
      .element(
        screen.getByRole("img", { name: "Active connection: analytics" })
      )
      .toBeVisible();
    expect(connect).toHaveBeenCalledWith(
      expect.objectContaining({ connectionId: "analytics" })
    );
    expect(store.active).toStrictEqual({
      connectionId: "analytics",
      database: "analytics",
    });
    await expect
      .element(screen.getByRole("img", { name: "Connected" }))
      .toBeVisible();
    await expect
      .element(screen.getByText("Use", { exact: true }))
      .toBeVisible();
    await expect
      .poll(() => screen.getByRole("img", { name: "Connected" }).query(), {
        timeout: 2000,
      })
      .toBeNull();
  });

  it("shows a failed connection in the row without moving the chip", async () => {
    reduced.value = isReduced;
    mockLauncherIpc({
      connections: [analytics],
      handlers: {
        connectToDatabase: vi
          .fn()
          .mockRejectedValue(new Error("password authentication failed")),
      },
    });
    const screen = renderRoot();
    await expect.element(option(screen, /analytics/)).toBeVisible();
    await combobox(screen).click();

    await userEvent.keyboard("{Enter}");

    await expect
      .element(screen.getByText("password authentication failed"))
      .toBeVisible();
    expect(
      screen.getByRole("img", { name: /Active connection/ }).query()
    ).toBeNull();
    await expect
      .poll(() => screen.getByText("PostgreSQL · localhost/analytics").query())
      .toBeNull();
    expect(screen.container).toMatchSnapshot();
  });
});

describe("restoring the active connection", () => {
  beforeEach(resetMotion);

  it("shows the remembered connection in the chip and footer", async () => {
    mockLauncherIpc({
      connections: [analytics],
      handlers: {
        getActiveConnection: () => ({
          connectionId: "analytics",
          database: "analytics",
        }),
      },
    });
    const screen = renderRoot();

    await expect
      .element(
        screen.getByRole("img", { name: "Active connection: analytics" })
      )
      .toBeVisible();
  });
});
