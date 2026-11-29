import type { RedactedAiSettings } from "@conch/rpc";

import { SAMPLE_CONNECTION_ID } from "@conch/rpc";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import type { CommandHandlers } from "@/test/ipc-mock";

import { AppProviders } from "@/components/app-providers";
import { ConnectionsProvider } from "@/components/launcher/connections/connections-provider";
import { demoSchemaPeek } from "@/lib/browser-schema-stub";
import { makeConnection } from "@/test/connection-fixture";
import { mockLauncherIpc } from "@/test/launcher-ipc";

import { WelcomeView } from "./welcome-view";

const SAMPLE = makeConnection({
  database: "sample/store.sqlite",
  host: "",
  id: SAMPLE_CONNECTION_ID,
  name: "Sample Store",
  type: "sqlite",
});

const AI_READY: RedactedAiSettings = {
  baseUrl: null,
  hasKey: true,
  keyHint: "a1b2",
  model: null,
  provider: "anthropic",
};

const renderWelcome = (handlers: CommandHandlers = {}) => {
  const finishOnboarding = vi.fn((_payload: Record<string, unknown>) => null);
  const store = mockLauncherIpc({
    handlers: {
      addSampleDatabase: () => SAMPLE,
      finishOnboarding,
      peekSchema: () => demoSchemaPeek(),
      ...handlers,
    },
  });
  const screen = render(
    <AppProviders>
      <ConnectionsProvider>
        <WelcomeView />
      </ConnectionsProvider>
    </AppProviders>
  );
  return { finishOnboarding, screen, store };
};

type Screen = ReturnType<typeof renderWelcome>["screen"];

const heading = (screen: Screen, name: string) =>
  screen.getByRole("heading", { name });

const primary = (screen: Screen, name: string | RegExp) =>
  screen.getByRole("button", { name });

const reachStep = async (screen: Screen, name: string, presses: number) => {
  await expect.element(heading(screen, "Welcome to Conch")).toHaveFocus();
  for (let press = 0; press < presses; press += 1) {
    await userEvent.keyboard("{Enter}");
  }
  await expect.element(heading(screen, name)).toHaveFocus();
};

const loginBox = (screen: Screen) =>
  screen.getByRole("checkbox", { name: "Open Conch at login" });

const addSample = async (screen: Screen) => {
  await screen
    .getByRole("button", { name: "Try the sample database instead" })
    .click();
  await expect
    .element(screen.getByText(/Connected to Sample Store · \d+ ms/))
    .toBeVisible();
};

describe("the welcome window", () => {
  it("opens on Welcome with its heading focused and one primary button", async () => {
    const { screen } = renderWelcome();

    await expect.element(heading(screen, "Welcome to Conch")).toHaveFocus();
    await expect
      .element(screen.getByRole("img", { name: "Step 1 of 5" }))
      .toBeVisible();
    await expect.element(primary(screen, /Get Started/)).toBeEnabled();
    expect(screen.getByRole("button", { name: "Back" }).query()).toBeNull();
    expect(screen.container).toMatchSnapshot();
  });

  it("moves forward with ↵ and back with ⌘[, showing the hotkey", async () => {
    const { screen } = renderWelcome();
    await reachStep(screen, "Your hotkey", 1);

    await expect
      .element(screen.getByRole("img", { name: "Step 2 of 5" }))
      .toBeVisible();
    await expect
      .element(screen.getByLabelText("⌥ ⇧ Space", { exact: true }))
      .toBeVisible();
    expect(screen.container).toMatchSnapshot();

    await userEvent.keyboard("{Meta>}[BracketLeft]{/Meta}");
    await expect.element(heading(screen, "Welcome to Conch")).toHaveFocus();
  });

  it("ignores Esc so a stray press never ends setup", async () => {
    const { finishOnboarding, screen } = renderWelcome();
    await reachStep(screen, "Your hotkey", 1);

    await userEvent.keyboard("{Escape}");

    await expect.element(heading(screen, "Your hotkey")).toBeVisible();
    expect(finishOnboarding).not.toHaveBeenCalled();
  });

  it("forwards the launcher hotkey, which this window would otherwise swallow", async () => {
    const toggleLauncher = vi.fn(() => null);
    const { screen } = renderWelcome({ toggleLauncher });
    await expect.element(heading(screen, "Welcome to Conch")).toHaveFocus();

    await userEvent.keyboard("{Alt>}{Shift>}[Space]{/Shift}{/Alt}");

    await expect
      .poll(() => toggleLauncher.mock.calls.at(0))
      .toStrictEqual([{ fromWindowKey: "welcome:main" }]);
  });
});

describe("the Connect step", () => {
  it("keeps Continue off until the sample database is connected and active", async () => {
    const { screen, store } = renderWelcome();
    await reachStep(screen, "Connect your database", 2);
    await expect.element(primary(screen, /Continue/)).toBeDisabled();
    expect(screen.container).toMatchSnapshot();

    await addSample(screen);

    await expect.element(primary(screen, /Continue/)).toBeEnabled();
    expect(store.active).toStrictEqual({
      connectionId: SAMPLE_CONNECTION_ID,
      database: "sample/store.sqlite",
    });
    expect(
      screen.getByRole("button", { name: "Skip for now" }).query()
    ).toBeNull();
  });

  it("opens the form filled from a pasted URL, then saves and connects", async () => {
    const { screen, store } = renderWelcome();
    await reachStep(screen, "Connect your database", 2);

    const url = screen.getByLabelText("Connection URL").element();
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      "text/plain",
      "postgres://app:secret@db.internal:6543/shop"
    );
    url.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      })
    );

    await expect
      .element(screen.getByLabelText("Host"))
      .toHaveValue("db.internal");
    await expect.element(screen.getByLabelText("Port")).toHaveValue(6543);
    await screen.getByLabelText("Connection name").fill("Shop");
    await screen.getByRole("button", { name: "Save connection" }).click();

    await expect
      .element(screen.getByText(/Connected to Shop · \d+ ms/))
      .toBeVisible();
    expect(store.connections.map((item) => item.name)).toStrictEqual(["Shop"]);
  });

  it("says a typed text is not a connection URL", async () => {
    const { screen } = renderWelcome();
    await reachStep(screen, "Connect your database", 2);

    await screen.getByLabelText("Connection URL").fill("not a url");
    await userEvent.keyboard("{Enter}");

    await expect
      .element(screen.getByText("That isn't a connection URL Conch can read."))
      .toBeVisible();
  });

  it("opens the form for an engine picked with the arrow keys", async () => {
    const { screen } = renderWelcome();
    await reachStep(screen, "Connect your database", 2);

    await screen.getByRole("button", { name: "PostgreSQL" }).element().focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect
      .element(screen.getByRole("button", { name: "SQLite" }))
      .toHaveFocus();
    await userEvent.keyboard("{Enter}");

    await expect
      .element(screen.getByLabelText("Connection name"))
      .toHaveFocus();
    expect(screen.getByLabelText("Host").query()).toBeNull();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect
      .element(screen.getByRole("button", { name: "Back to engines" }))
      .toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect
      .element(heading(screen, "Connect your database"))
      .toHaveFocus();
    await expect
      .element(screen.getByRole("group", { name: "Database engines" }))
      .toBeVisible();
  });

  it("shows why a saved connection could not connect, and offers to edit it", async () => {
    const { screen } = renderWelcome({
      connectToDatabase: () => {
        throw new Error("password authentication failed");
      },
    });
    await reachStep(screen, "Connect your database", 2);
    await screen
      .getByRole("button", { name: "Try the sample database instead" })
      .click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "Couldn’t connect to Sample Store: password authentication failed"
      );
    await expect.element(primary(screen, /Continue/)).toBeDisabled();
    expect(screen.container).toMatchSnapshot();

    await screen.getByRole("button", { name: "Edit connection" }).click();
    await expect
      .element(screen.getByLabelText("Connection name"))
      .toHaveValue("Sample Store");
  });

  it("skips ahead without a database", async () => {
    const { screen } = renderWelcome();
    await reachStep(screen, "Connect your database", 2);

    await screen.getByRole("button", { name: "Skip for now" }).click();

    await expect
      .element(heading(screen, "Choose how Conch writes SQL"))
      .toHaveFocus();
  });
});

describe("the AI step", () => {
  it("lists providers as choices and enables Continue once one is saved", async () => {
    const { screen } = renderWelcome({ getAiSettings: () => null });
    await reachStep(screen, "Connect your database", 2);
    await screen.getByRole("button", { name: "Skip for now" }).click();

    await expect
      .element(screen.getByRole("radio", { name: /Anthropic/ }))
      .toBeChecked();
    await expect.element(primary(screen, /Continue/)).toBeDisabled();
    expect(screen.container).toMatchSnapshot();

    await screen.getByRole("radio", { name: /Local/ }).click();
    await expect.element(screen.getByLabelText("Base URL")).toBeVisible();
    expect(screen.getByLabelText("API key").query()).toBeNull();
  });

  it("lets someone who already set a provider continue", async () => {
    const { screen } = renderWelcome({ getAiSettings: () => AI_READY });
    await reachStep(screen, "Connect your database", 2);
    await screen.getByRole("button", { name: "Skip for now" }).click();

    await expect.element(primary(screen, /Continue/)).toBeEnabled();
    expect(screen.getByRole("button", { name: "Skip" }).query()).toBeNull();
  });
});

describe("the Ready step", () => {
  it("suggests questions and stages the chosen one in the launcher", async () => {
    const { finishOnboarding, screen } = renderWelcome({
      getAiSettings: () => AI_READY,
    });
    await reachStep(screen, "Connect your database", 2);
    await addSample(screen);
    await userEvent.keyboard("{Enter}");
    await expect
      .element(heading(screen, "Choose how Conch writes SQL"))
      .toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(heading(screen, "You’re all set")).toHaveFocus();

    const row = screen.getByRole("button", { name: "Orders by status" });
    await expect.element(row).toBeVisible();
    expect(screen.container).toMatchSnapshot();
    await row.click();

    await expect
      .poll(() => finishOnboarding.mock.calls)
      .toStrictEqual([
        [
          {
            outcome: "finished",
            tryView: {
              connection: SAMPLE_CONNECTION_ID,
              kind: "ask-draft",
              prompt: "Orders by status",
            },
          },
        ],
      ]);
  });

  it("offers SQL and table browsing without a model, and records the skip", async () => {
    const { finishOnboarding, screen } = renderWelcome({
      getAiSettings: () => null,
    });
    await reachStep(screen, "Connect your database", 2);
    await addSample(screen);
    await userEvent.keyboard("{Enter}");
    await screen.getByRole("button", { exact: true, name: "Skip" }).click();

    await expect
      .element(screen.getByRole("button", { name: "#events" }))
      .toBeVisible();
    await screen
      .getByRole("button", { name: "> SELECT * FROM events LIMIT 20" })
      .click();

    await expect
      .poll(() => finishOnboarding.mock.calls)
      .toStrictEqual([
        [
          {
            outcome: "skipped",
            tryView: {
              connection: SAMPLE_CONNECTION_ID,
              kind: "ask-draft",
              prompt: "> SELECT * FROM events LIMIT 20",
            },
          },
        ],
      ]);
  });

  it("opens the launcher at its root with Open Conch, and says when that fails", async () => {
    const finishOnboarding = vi
      .fn()
      .mockRejectedValueOnce(new Error("The settings file is read-only."))
      .mockResolvedValue(null);
    const { screen } = renderWelcome({ finishOnboarding });
    await reachStep(screen, "Connect your database", 2);
    await screen.getByRole("button", { name: "Skip for now" }).click();
    await screen.getByRole("button", { exact: true, name: "Skip" }).click();
    await expect.element(heading(screen, "You’re all set")).toHaveFocus();
    expect(screen.getByRole("list", { name: "Try first" }).query()).toBeNull();

    await userEvent.keyboard("{Enter}");
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("The settings file is read-only.");

    await userEvent.keyboard("{Enter}");
    await expect.poll(() => finishOnboarding.mock.calls.length).toBe(2);
    expect(finishOnboarding).toHaveBeenLastCalledWith({
      outcome: "skipped",
      tryView: "root",
    });
  });

  const reachReady = async (screen: Screen) => {
    await reachStep(screen, "Connect your database", 2);
    await screen.getByRole("button", { name: "Skip for now" }).click();
    await screen.getByRole("button", { exact: true, name: "Skip" }).click();
    await expect.element(heading(screen, "You’re all set")).toHaveFocus();
  };

  it("turns on opening at login as setup finishes", async () => {
    const calls: string[] = [];
    const setLoginItem = vi.fn((payload: Record<string, unknown>) => {
      calls.push(`login:${String(payload.enabled)}`);
      return "enabled";
    });
    const { screen } = renderWelcome({
      finishOnboarding: () => {
        calls.push("finish");
        return null;
      },
      setLoginItem,
    });
    await reachReady(screen);
    await expect.element(loginBox(screen)).toBeChecked();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => calls).toStrictEqual(["login:true", "finish"]);
  });

  it("leaves the login item alone when it is turned off", async () => {
    const setLoginItem = vi.fn(() => "enabled");
    const { finishOnboarding, screen } = renderWelcome({ setLoginItem });
    await reachReady(screen);
    await loginBox(screen).click();
    await expect.element(loginBox(screen)).not.toBeChecked();
    await screen.getByRole("button", { name: /Open Conch/ }).click();
    await expect.poll(() => finishOnboarding.mock.calls.length).toBe(1);
    expect(setLoginItem).not.toHaveBeenCalled();
  });

  it("still finishes when the login item can't be changed", async () => {
    const { finishOnboarding, screen } = renderWelcome({
      setLoginItem: () => {
        throw new Error("Operation not permitted");
      },
    });
    vi.spyOn(console, "error").mockImplementation(vi.fn());
    await reachReady(screen);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => finishOnboarding.mock.calls.length).toBe(1);
  });

  it("asks for approval in System Settings when macOS is waiting on it", async () => {
    const openLoginItemSettings = vi.fn(() => null);
    const { screen } = renderWelcome({
      getLoginItem: () => "requires-approval",
      openLoginItemSettings,
    });
    await reachReady(screen);
    await expect
      .element(
        screen.getByText(
          "Allow Conch in System Settings → General → Login Items."
        )
      )
      .toBeVisible();
    await screen.getByRole("button", { name: "Open Login Items" }).click();
    expect(openLoginItemSettings).toHaveBeenCalledOnce();
  });

  it("says when this build can't open at login", async () => {
    const { screen } = renderWelcome({ getLoginItem: () => "unavailable" });
    await reachReady(screen);
    await expect.element(loginBox(screen)).toBeDisabled();
    await expect
      .element(screen.getByText("Not available in this build of Conch."))
      .toBeVisible();
  });
});

describe("the Hotkey step", () => {
  it("records a new hotkey and shows it again on Ready", async () => {
    const pauses: boolean[] = [];
    const setLauncherHotkey = vi.fn((payload: Record<string, unknown>) => ({
      accelerator: String(payload.accelerator),
      ok: true,
    }));
    const { screen } = renderWelcome({
      pauseLauncherHotkey: (payload) => {
        pauses.push(Boolean(payload.paused));
        return null;
      },
      setLauncherHotkey,
    });
    await reachStep(screen, "Your hotkey", 1);
    await screen.getByRole("button", { name: /^Hotkey ⌥ ⇧ Space/ }).click();
    await expect
      .element(screen.getByText("Press the keys you want"))
      .toBeVisible();
    await userEvent.keyboard("{Control>}{Alt>}k{/Alt}{/Control}");

    await expect
      .element(screen.getByLabelText("⌃ ⌥ K", { exact: true }))
      .toBeVisible();
    expect(setLauncherHotkey).toHaveBeenCalledWith({
      accelerator: "Control+Option+K",
    });
    await expect.poll(() => pauses).toStrictEqual([true, false]);
    await expect.element(heading(screen, "Your hotkey")).toBeVisible();
  });

  it("does not move on when ↵ starts recording", async () => {
    const { screen } = renderWelcome();
    await reachStep(screen, "Your hotkey", 1);
    await userEvent.keyboard("{Tab}");
    const recorder = screen.getByRole("button", {
      name: /^(?:Hotkey ⌥ ⇧ Space|Press the keys you want)/,
    });
    await expect.element(recorder).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(recorder).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("{Escape}");
    await expect.element(recorder).toHaveAttribute("aria-pressed", "false");
    await expect.element(heading(screen, "Your hotkey")).toBeVisible();
  });
});
