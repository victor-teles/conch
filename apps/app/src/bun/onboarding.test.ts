import type * as NodeOs from "node:os";

import { mkdtempSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const TMP_HOME = mkdtempSync(path.join(os.tmpdir(), "conch-onboarding-"));

vi.mock<typeof NodeOs>(import("node:os"), async () => {
  const actual = await vi.importActual<typeof NodeOs>("node:os");
  return {
    ...actual,
    default: { ...actual, homedir: () => TMP_HOME },
    homedir: () => TMP_HOME,
  };
});

const { getConfig, saveConfig } = await import("@conch/core");
const { createOnboarding, readOnboarding, shouldOpenWelcome } =
  await import("./onboarding.ts");

const resolved = <T>(value: T): Promise<T> => {
  const settled = value;
  return Promise.resolve(settled);
};

const NOW = new Date("2026-11-28T09:00:00.000Z");

const onboardingWith = (connections: number) => {
  const calls: string[] = [];
  const onboarding = createOnboarding({
    closeWindow: () => calls.push("close"),
    countConnections: () => resolved(connections),
    now: () => NOW,
    openWindow: async () => {
      calls.push("open");
      await resolved(null);
    },
    showLauncher: (view) => calls.push(`show:${JSON.stringify(view)}`),
  });
  return { calls, onboarding };
};

describe("shouldOpenWelcome", () => {
  it("opens for a new user with no connections", () => {
    expect(shouldOpenWelcome(undefined, 0)).toBe("open");
  });

  it("marks someone who already has connections without opening", () => {
    expect(shouldOpenWelcome(undefined, 2)).toBe("mark-existing");
  });

  it("never opens again once recorded, even with no connections", () => {
    expect(
      shouldOpenWelcome(
        { completedAt: NOW.toISOString(), outcome: "closed" },
        0
      )
    ).toBe("skip");
  });
});

describe("onboarding at launch", () => {
  beforeEach(async () => {
    await fs.rm(path.join(TMP_HOME, ".config"), {
      force: true,
      recursive: true,
    });
    await saveConfig({ launcherHotkey: "Option+Space" });
  });

  afterAll(async () => {
    await fs.rm(TMP_HOME, { force: true, recursive: true });
  });

  it("writes existing-user for someone with connections and keeps other keys", async () => {
    const { onboarding } = onboardingWith(3);
    await expect(onboarding.decideAtLaunch()).resolves.toBe("mark-existing");
    const config = await getConfig();
    expect(config.onboarding).toStrictEqual({
      completedAt: NOW.toISOString(),
      outcome: "existing-user",
    });
    expect(config.launcherHotkey).toBe("Option+Space");
  });

  it("asks to open and writes nothing for a new user", async () => {
    const { onboarding } = onboardingWith(0);
    await expect(onboarding.decideAtLaunch()).resolves.toBe("open");
    await expect(readOnboarding()).resolves.toBeUndefined();
  });

  it("reads a corrupt record as absent once, then overwrites it", async () => {
    await saveConfig({ onboarding: { completedAt: "", outcome: "maybe" } });
    const { onboarding } = onboardingWith(1);
    await expect(onboarding.decideAtLaunch()).resolves.toBe("mark-existing");
    await expect(readOnboarding()).resolves.toStrictEqual({
      completedAt: NOW.toISOString(),
      outcome: "existing-user",
    });
    await expect(onboarding.decideAtLaunch()).resolves.toBe("skip");
  });

  it("opens nothing when the config cannot be read", async () => {
    await fs.writeFile(path.join(TMP_HOME, ".config/conch/conch.json"), "{");
    const { onboarding } = onboardingWith(0);
    await expect(onboarding.decideAtLaunch()).resolves.toBe("skip");
  });
});

describe("finishing and closing", () => {
  beforeEach(async () => {
    await fs.rm(path.join(TMP_HOME, ".config"), {
      force: true,
      recursive: true,
    });
  });

  it("records the outcome, closes the window, then shows the staged view", async () => {
    const { calls, onboarding } = onboardingWith(1);
    const tryView = {
      connection: "sample-store",
      kind: "ask-draft",
      prompt: "Orders by status",
    } as const;
    await onboarding.finish({ outcome: "finished", tryView });
    expect(calls).toStrictEqual(["close", `show:${JSON.stringify(tryView)}`]);
    await expect(readOnboarding()).resolves.toMatchObject({
      outcome: "finished",
    });
  });

  it("shows the root when nothing is staged", async () => {
    const { calls, onboarding } = onboardingWith(0);
    await onboarding.finish({ outcome: "skipped", tryView: null });
    expect(calls).toStrictEqual(["close", 'show:"root"']);
  });

  it.each([
    ["settings"],
    [{ kind: "widget-run", widgetId: "w1" }],
    [{ kind: "ask-draft", prompt: "" }],
  ])(
    "rejects a staged view other than root or an ask draft: %j",
    async (tryView) => {
      const { calls, onboarding } = onboardingWith(0);
      await expect(
        onboarding.finish({ outcome: "finished", tryView })
      ).rejects.toThrow(/invalid/i);
      expect(calls).toStrictEqual([]);
      await expect(readOnboarding()).resolves.toBeUndefined();
    }
  );

  it("records a close only when nothing was recorded yet", async () => {
    const { onboarding } = onboardingWith(0);
    await onboarding.windowClosed();
    await expect(readOnboarding()).resolves.toMatchObject({
      outcome: "closed",
    });
    await onboarding.finish({ outcome: "finished", tryView: null });
    await onboarding.windowClosed();
    await expect(readOnboarding()).resolves.toMatchObject({
      outcome: "finished",
    });
  });
});
