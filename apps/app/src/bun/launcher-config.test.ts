import type * as NodeOs from "node:os";

import { mkdtempSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ExperimentalTraces } from "./launcher-config.ts";

const TMP_HOME = mkdtempSync(path.join(os.tmpdir(), "conch-launcher-config-"));

vi.mock<typeof NodeOs>(import("node:os"), async () => {
  const actual = await vi.importActual<typeof NodeOs>("node:os");
  return {
    ...actual,
    default: { ...actual, homedir: () => TMP_HOME },
    homedir: () => TMP_HOME,
  };
});

const { configPath, getConfig, saveConfig } = await import("@conch/core");
const {
  hasExperimentalData,
  readExperimental,
  readLauncherHotkey,
  writeExperimental,
  writeLauncherHotkey,
} = await import("./launcher-config.ts");

const resolved = <T>(value: T): Promise<T> => {
  const settled = value;
  return Promise.resolve(settled);
};

const none = () => resolved([]);

const traces = (
  overrides: Partial<ExperimentalTraces> = {}
): ExperimentalTraces => ({
  actions: none,
  httpEndpoints: none,
  mcpServers: none,
  miniApps: none,
  widgets: none,
  ...overrides,
});

const sqlWidget = { source: { kind: "sql" } };

const savedConfig = async (): Promise<unknown> =>
  JSON.parse(await fs.readFile(configPath(), "utf8"));

describe("launcher config: experimental features", () => {
  beforeEach(async () => {
    await fs.rm(path.join(TMP_HOME, ".config"), {
      force: true,
      recursive: true,
    });
    await saveConfig({ clipboardLookups: true });
  });

  afterAll(async () => {
    await fs.rm(TMP_HOME, { force: true, recursive: true });
  });

  describe("hasExperimentalData", () => {
    it("is false for a fresh install and for plain SQL widgets", async () => {
      await expect(hasExperimentalData(traces())).resolves.toBeFalsy();
      await expect(
        hasExperimentalData(traces({ widgets: () => resolved([sqlWidget]) }))
      ).resolves.toBeFalsy();
    });

    it.each<[string, Partial<ExperimentalTraces>]>([
      ["a saved app", { miniApps: () => resolved([{ id: "app" }]) }],
      ["a saved action", { actions: () => resolved([{ id: "refund" }]) }],
      ["an MCP server", { mcpServers: () => resolved([{ id: "stripe" }]) }],
      ["an HTTP endpoint", { httpEndpoints: () => resolved([{ id: "api" }]) }],
      [
        "a widget that reads a source",
        {
          widgets: () => resolved([sqlWidget, { source: { kind: "http" } }]),
        },
      ],
    ])("is true with %s", async (_, override) => {
      await expect(hasExperimentalData(traces(override))).resolves.toBeTruthy();
    });
  });

  describe("readExperimental", () => {
    it("is off on a fresh install and remembers that", async () => {
      const priorUse = vi.fn(() => resolved(false));

      await expect(readExperimental(priorUse)).resolves.toBeFalsy();
      await expect(readExperimental(priorUse)).resolves.toBeFalsy();

      expect(priorUse).toHaveBeenCalledOnce();
      await expect(savedConfig()).resolves.toStrictEqual({
        clipboardLookups: true,
        experimental: false,
      });
    });

    it("is on when the stores show prior use, and stays on", async () => {
      const priorUse = vi.fn(() => resolved(true));

      await expect(readExperimental(priorUse)).resolves.toBeTruthy();
      await expect(readExperimental(priorUse)).resolves.toBeTruthy();

      expect(priorUse).toHaveBeenCalledOnce();
      await expect(getConfig()).resolves.toMatchObject({ experimental: true });
    });

    it("keeps a saved choice without looking at the stores", async () => {
      await saveConfig({ experimental: false });
      const priorUse = vi.fn(() => resolved(true));

      await expect(readExperimental(priorUse)).resolves.toBeFalsy();

      expect(priorUse).not.toHaveBeenCalled();
    });
  });

  describe("writeLauncherHotkey", () => {
    it("saves the hotkey that the next launch reads", async () => {
      await writeLauncherHotkey("Control+Option+K");

      await expect(readLauncherHotkey()).resolves.toBe("Control+Option+K");
      await expect(savedConfig()).resolves.toStrictEqual({
        clipboardLookups: true,
        launcherHotkey: "Control+Option+K",
      });
    });

    it("refuses an empty hotkey and keeps the config", async () => {
      await expect(writeLauncherHotkey("  ")).rejects.toThrow(/too small/iu);

      await expect(savedConfig()).resolves.toStrictEqual({
        clipboardLookups: true,
      });
    });
  });

  describe("writeExperimental", () => {
    it("saves the choice next to the other settings", async () => {
      await expect(writeExperimental(true)).resolves.toBeTruthy();

      await expect(savedConfig()).resolves.toStrictEqual({
        clipboardLookups: true,
        experimental: true,
      });
    });

    it("refuses anything but a boolean", async () => {
      // @ts-expect-error the RPC boundary can hand bun any JSON value
      await expect(writeExperimental("yes")).rejects.toThrow(
        /expected boolean/iu
      );

      await expect(savedConfig()).resolves.toStrictEqual({
        clipboardLookups: true,
      });
    });
  });
});
