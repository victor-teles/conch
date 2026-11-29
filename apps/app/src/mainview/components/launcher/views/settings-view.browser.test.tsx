import type { RedactedAiSettings } from "@conch/rpc";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import type { CommandHandlers } from "@/test/ipc-mock";

import { AppProviders } from "@/components/app-providers";
import { ExperimentalProvider } from "@/components/experimental/experimental-provider";
import { ConnectionsProvider } from "@/components/launcher/connections/connections-provider";
import { SourcesProvider } from "@/components/sources/sources-provider";
import { initTheme } from "@/lib/theme/theme-store";
import { mockLauncherIpc } from "@/test/launcher-ipc";
import { makeServer } from "@/test/source-fixtures";

import { SettingsView } from "./settings-view";

const reduced = vi.hoisted(() => ({ value: false }));

vi.mock(import("motion/react"), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useReducedMotion: () => reduced.value };
});

const STORED: RedactedAiSettings = {
  baseUrl: null,
  hasKey: true,
  keyHint: "a1b2",
  model: null,
  provider: "anthropic",
};

const renderSettings = (handlers: CommandHandlers = {}, onBack = vi.fn()) => {
  mockLauncherIpc({ handlers });
  return render(
    <AppProviders>
      <ConnectionsProvider>
        <SettingsView
          onBack={onBack}
          onOpenActivity={vi.fn()}
          onOpenAgents={vi.fn()}
          onOpenSource={vi.fn()}
          onOpenThemes={vi.fn()}
          onOpenWatches={vi.fn()}
        />
      </ConnectionsProvider>
    </AppProviders>
  );
};

type Screen = ReturnType<typeof renderSettings>;

const aiForm = (screen: Screen) =>
  screen.getByRole("form", { name: "AI provider" });

const resetMotion = () => {
  reduced.value = false;
};

describe("settings view — AI", () => {
  beforeEach(resetMotion);

  it("shows a placeholder while AI settings load", async () => {
    const pending = Promise.withResolvers<null>();
    const screen = renderSettings({ getAiSettings: () => pending.promise });

    await expect
      .element(screen.getByRole("status", { name: "Loading AI settings" }))
      .toBeVisible();
    pending.resolve(null);
    await expect.element(aiForm(screen)).toBeVisible();
  });

  it("starts with an empty key field when nothing is stored", async () => {
    const screen = renderSettings();

    await expect
      .element(screen.getByRole("textbox", { name: "Model" }))
      .toHaveAttribute("placeholder", "claude-opus-5-5 (default)");
    await expect.element(screen.getByLabelText("API key")).toHaveValue("");
    expect(
      screen.getByRole("img", { name: "Stored API key" }).query()
    ).toBeNull();
    expect(aiForm(screen).element()).toMatchSnapshot();
  });

  it("shows a stored key only as its last four characters", async () => {
    const screen = renderSettings({ getAiSettings: () => STORED });

    await expect
      .element(screen.getByRole("img", { name: "Stored API key" }))
      .toHaveTextContent("•••• a1b2");
    expect(aiForm(screen).element()).toMatchSnapshot();
  });

  it("saves without a key when the stored key is untouched", async () => {
    const save = vi.fn(() => ({ ...STORED, model: "claude-haiku-5-5" }));
    const screen = renderSettings({
      getAiSettings: () => STORED,
      saveAiSettings: save,
    });

    await screen.getByRole("button", { name: "claude-haiku-5-5" }).click();
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("button", { name: "Saved" }))
      .toBeVisible();
    expect(save).toHaveBeenCalledWith({
      apiKey: undefined,
      baseUrl: undefined,
      model: "claude-haiku-5-5",
      provider: "anthropic",
    });
  });

  it("clears the stored key", async () => {
    const clear = vi.fn(() => ({ ...STORED, hasKey: false, keyHint: null }));
    const screen = renderSettings({
      clearAiKey: clear,
      getAiSettings: () => STORED,
    });

    await screen.getByRole("button", { name: "Clear" }).click();
    await expect.element(screen.getByLabelText("API key")).toHaveValue("");
    expect(clear).toHaveBeenCalledOnce();
  });

  it("asks for a base URL instead of a key for a local model", async () => {
    const screen = renderSettings({ getAiSettings: () => STORED });
    await screen.getByRole("combobox", { name: "Provider" }).click();
    await screen.getByRole("option", { name: /Local/ }).click();

    await expect
      .element(screen.getByRole("textbox", { name: "Base URL" }))
      .toHaveValue("http://localhost:11434/v1");
    expect(screen.getByLabelText("API key").query()).toBeNull();
  });

  it("reports a passing test with its latency", async () => {
    const screen = renderSettings({
      getAiSettings: () => STORED,
      testAiSettings: () => ({
        latencyMs: 412,
        message: "Connected to claude-opus-5-5",
        ok: true,
      }),
    });

    await screen.getByRole("button", { name: "Test" }).click();
    await expect
      .element(screen.getByText("Connected to claude-opus-5-5"))
      .toBeVisible();
    await expect.element(screen.getByText("412 ms")).toBeVisible();
  });

  it("reports a failing test", async () => {
    const screen = renderSettings({
      getAiSettings: () => STORED,
      testAiSettings: () => ({
        latencyMs: 80,
        message: "Invalid API key. Check the key in Settings.",
        ok: false,
      }),
    });

    await screen.getByRole("button", { name: "Test" }).click();
    await expect
      .element(screen.getByRole("img", { name: "Test failed" }))
      .toBeVisible();
    await expect
      .element(screen.getByText("Invalid API key. Check the key in Settings."))
      .toBeVisible();
  });

  it("shows a save failure inline", async () => {
    const screen = renderSettings({
      saveAiSettings: vi.fn().mockRejectedValue(new Error("Disk is read-only")),
    });

    await screen.getByLabelText("API key").fill("sk-ant-0123456789");
    await screen.getByRole("button", { name: "Save" }).click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Disk is read-only");
  });

  it("retries after AI settings fail to load", async () => {
    const getAiSettings = vi
      .fn()
      .mockRejectedValueOnce(new Error("Decryption failed"))
      .mockResolvedValueOnce(null);
    const screen = renderSettings({ getAiSettings: () => getAiSettings() });

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Decryption failed");
    await screen.getByRole("button", { name: "Retry" }).click();
    await expect.element(aiForm(screen)).toBeVisible();
  });
});

describe.each([
  ["full motion", false],
  ["reduced motion", true],
])("replacing the API key with %s", (_label, isReduced) => {
  beforeEach(resetMotion);

  it("swaps the mask for a focused field and sends the new key", async () => {
    reduced.value = isReduced;
    const save = vi.fn(() => ({ ...STORED, keyHint: "wxyz" }));
    const screen = renderSettings({
      getAiSettings: () => STORED,
      saveAiSettings: save,
    });

    await screen.getByRole("button", { name: "Replace" }).click();
    const field = screen.getByLabelText("API key");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("sk-ant-new-0000wxyz{Enter}");

    await expect
      .element(screen.getByRole("img", { name: "Stored API key" }))
      .toHaveTextContent("•••• wxyz");
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "sk-ant-new-0000wxyz" })
    );
  });

  it("keeps the stored key when the replacement is abandoned", async () => {
    reduced.value = isReduced;
    const screen = renderSettings({ getAiSettings: () => STORED });

    await screen.getByRole("button", { name: "Replace" }).click();
    await screen.getByRole("button", { name: "Keep" }).click();
    await expect
      .element(screen.getByRole("img", { name: "Stored API key" }))
      .toBeVisible();
  });
});

describe("settings view — launcher", () => {
  beforeEach(resetMotion);

  it("shows the configured hotkey", async () => {
    const screen = renderSettings({ getLauncherHotkey: () => "Control+Space" });
    await expect
      .element(screen.getByLabelText("⌃ Space", { exact: true }))
      .toBeVisible();
  });

  it("reports a hotkey read failure and retries", async () => {
    const getLauncherHotkey = vi
      .fn()
      .mockRejectedValueOnce(new Error("Config file is unreadable."))
      .mockResolvedValueOnce("Option+Shift+Space");
    const screen = renderSettings({
      getLauncherHotkey: () => getLauncherHotkey(),
    });

    await expect
      .element(screen.getByText("Config file is unreadable."))
      .toBeVisible();
    await expect.element(aiForm(screen)).toBeVisible();
    await screen.getByRole("button", { name: "Retry" }).click();
    await expect
      .element(screen.getByLabelText("⌥ ⇧ Space", { exact: true }))
      .toBeVisible();
  });

  it("switches appearance with clicks and arrow keys", async () => {
    const screen = renderSettings();
    await initTheme();
    const appearance = screen.getByRole("radiogroup", { name: "Appearance" });
    const radio = (name: string) => appearance.getByRole("radio", { name });

    await expect.element(radio("Dark")).toHaveAttribute("aria-checked", "true");
    await radio("Light").click();
    await expect
      .element(radio("Light"))
      .toHaveAttribute("aria-checked", "true");
    await expect
      .poll(() => document.documentElement.classList.contains("light"))
      .toBe(true);

    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(radio("Dark")).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect
      .element(radio("System"))
      .toHaveAttribute("aria-checked", "true");
  });

  it("opens Themes and names the theme in use", async () => {
    const onOpenThemes = vi.fn();
    mockLauncherIpc();
    await initTheme();
    const screen = render(
      <AppProviders>
        <ConnectionsProvider>
          <SettingsView
            onBack={vi.fn()}
            onOpenActivity={vi.fn()}
            onOpenAgents={vi.fn()}
            onOpenSource={vi.fn()}
            onOpenThemes={onOpenThemes}
            onOpenWatches={vi.fn()}
          />
        </ConnectionsProvider>
      </AppProviders>
    );
    await expect.element(screen.getByText("Conch Dark")).toBeVisible();
    await screen.getByRole("button", { name: "Open themes" }).click();
    expect(onOpenThemes).toHaveBeenCalledOnce();
  });

  it("goes back from the header button", async () => {
    const onBack = vi.fn();
    const screen = renderSettings({}, onBack);
    await screen.getByRole("button", { name: "Back" }).click();
    expect(onBack).toHaveBeenCalledOnce();
  });
});

describe("settings view — about", () => {
  beforeEach(resetMotion);

  it("shows the version alone on a stable build", async () => {
    const screen = renderSettings({});

    await expect
      .element(screen.getByText("1.4.0", { exact: true }))
      .toBeVisible();
  });

  it("names the channel of a beta build", async () => {
    const screen = renderSettings({ getUpdateChannel: () => "beta" });

    await expect.element(screen.getByText("1.4.0 · Beta")).toBeVisible();
  });

  it("checks for updates and reports being current", async () => {
    const screen = renderSettings({ checkForUpdate: () => null });
    await screen.getByRole("button", { name: "Check Now" }).click();
    await expect
      .element(screen.getByText("You're on the latest version."))
      .toBeVisible();
  });

  it("offers to install an available update", async () => {
    const install = vi.fn(() => true);
    const screen = renderSettings({
      checkForUpdate: () => ({
        currentVersion: "1.4.0",
        date: null,
        notes: null,
        version: "1.5.0",
      }),
      installUpdate: install,
    });

    await screen.getByRole("button", { name: "Check Now" }).click();
    await expect
      .element(screen.getByText("Version 1.5.0 is ready to install."))
      .toBeVisible();
    await screen.getByRole("button", { name: "Install and Restart" }).click();
    await expect.element(screen.getByText("Installing 1.5.0…")).toBeVisible();
    expect(install).toHaveBeenCalledOnce();
  });

  it("reports a failed update check", async () => {
    const screen = renderSettings({
      checkForUpdate: vi.fn().mockRejectedValue(new Error("Offline")),
    });
    await screen.getByRole("button", { name: "Check Now" }).click();
    await expect.element(screen.getByText("Offline")).toBeVisible();
  });
});

describe("settings view — background", () => {
  beforeEach(resetMotion);

  it("opens the watched widgets", async () => {
    mockLauncherIpc();
    const onOpenWatches = vi.fn();
    const screen = render(
      <AppProviders>
        <ConnectionsProvider>
          <SettingsView
            onBack={vi.fn()}
            onOpenActivity={vi.fn()}
            onOpenAgents={vi.fn()}
            onOpenSource={vi.fn()}
            onOpenThemes={vi.fn()}
            onOpenWatches={onOpenWatches}
          />
        </ConnectionsProvider>
      </AppProviders>
    );
    await expect
      .element(screen.getByRole("region", { name: "Background" }))
      .toBeVisible();
    await screen.getByRole("button", { name: "Open watched widgets" }).click();
    expect(onOpenWatches).toHaveBeenCalledOnce();
  });
});

describe("settings view — agents", () => {
  beforeEach(resetMotion);

  it("opens Agents (MCP) from its own group", async () => {
    mockLauncherIpc();
    const onOpenAgents = vi.fn();
    const screen = render(
      <AppProviders>
        <ConnectionsProvider>
          <SettingsView
            onBack={vi.fn()}
            onOpenActivity={vi.fn()}
            onOpenAgents={onOpenAgents}
            onOpenSource={vi.fn()}
            onOpenThemes={vi.fn()}
            onOpenWatches={vi.fn()}
          />
        </ConnectionsProvider>
      </AppProviders>
    );
    const open = screen.getByRole("button", { name: "Open Agents (MCP)" });
    await expect
      .element(screen.getByRole("region", { name: "Agents" }))
      .toBeVisible();
    await expect.element(open).toHaveTextContent("Off");
    await open.click();
    expect(onOpenAgents).toHaveBeenCalledOnce();
  });
});

const toggle = (screen: Screen) =>
  screen.getByRole("checkbox", { name: "Apps, write actions and sources" });

describe("settings view — experimental", () => {
  beforeEach(resetMotion);

  const renderGated = (handlers: CommandHandlers) => {
    mockLauncherIpc({ handlers });
    return render(
      <AppProviders>
        <ExperimentalProvider>
          <ConnectionsProvider>
            <SourcesProvider>
              <SettingsView
                onBack={vi.fn()}
                onOpenActivity={vi.fn()}
                onOpenAgents={vi.fn()}
                onOpenSource={vi.fn()}
                onOpenThemes={vi.fn()}
                onOpenWatches={vi.fn()}
              />
            </SourcesProvider>
          </ConnectionsProvider>
        </ExperimentalProvider>
      </AppProviders>
    );
  };

  it("hides Actions and Sources until the switch is on", async () => {
    const setExperimental = vi.fn((payload: Record<string, unknown>) => ({
      enabled: payload.enabled,
    }));
    const screen = renderGated({
      getExperimental: () => ({ enabled: false, hasActivity: false }),
      setExperimental,
    });

    await expect.element(toggle(screen)).not.toBeChecked();
    await expect
      .element(screen.getByText(/Small tools you describe/))
      .toBeVisible();
    expect(screen.getByRole("region", { name: "Actions" }).query()).toBeNull();
    expect(screen.getByRole("region", { name: "Sources" }).query()).toBeNull();
    const groups = screen
      .getByRole("heading", { level: 2 })
      .elements()
      .map((heading) => heading.textContent);
    expect(groups.slice(-3)).toStrictEqual(["Agents", "Experimental", "About"]);

    await toggle(screen).click();

    expect(setExperimental).toHaveBeenCalledWith({ enabled: true });
    await expect.element(toggle(screen)).toBeChecked();
    await expect
      .element(screen.getByRole("region", { name: "Actions" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("region", { name: "Sources" }))
      .toBeVisible();
  });

  it("keeps Activity and saved sources reachable with the switch off", async () => {
    const screen = renderGated({
      getExperimental: () => ({ enabled: false, hasActivity: true }),
      listMcpServers: () => [makeServer()],
    });

    await expect
      .element(screen.getByRole("region", { name: "Actions" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("region", { name: "Sources" }))
      .toBeVisible();
  });

  it("puts the switch back and says so when saving fails", async () => {
    const screen = renderGated({
      getExperimental: () => ({ enabled: true, hasActivity: false }),
      setExperimental: () => {
        throw new Error("Disk is full.");
      },
    });

    await toggle(screen).click();

    await expect.element(screen.getByText("Disk is full.")).toBeVisible();
    await expect.element(toggle(screen)).toBeChecked();
    await expect
      .element(screen.getByRole("region", { name: "Sources" }))
      .toBeVisible();
  });

  it("offers a retry when the switch can't be read", async () => {
    const read = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("Settings could not be read.");
      })
      .mockReturnValue({ enabled: false, hasActivity: false });
    const screen = renderGated({ getExperimental: () => read() });

    const region = screen.getByRole("region", { name: "Experimental" });
    await expect
      .element(region.getByRole("alert"))
      .toHaveTextContent("Settings could not be read.");
    await region.getByRole("button", { name: "Retry" }).click();
    await expect.element(toggle(screen)).toBeVisible();
  });
});
