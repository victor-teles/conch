import { describe, expect, it, vi } from "vitest";

import { createLoginItemService } from "./login-item.ts";
import {
  APPROVED_KEY,
  createWindowsLoginItem,
  installedApp,
  RUN_KEY,
} from "./windows-login-item.ts";

const LOCAL = String.raw`C:\Users\ana\AppData\Local`;
const BIN = String.raw`${LOCAL}\dev.useconch.app\stable\app\bin`;
const APP = { launcher: `${BIN}\\launcher.exe`, valueName: "Conch" };
const COMMAND = `"${APP.launcher}"`;

const fakeRegistry = () => {
  const values = new Map<string, string | Uint8Array>();
  const at = (key: string, name: string) => values.get(`${key}|${name}`);
  return {
    readBytes: (key: string, name: string) => {
      const value = at(key, name);
      return value instanceof Uint8Array ? value : null;
    },
    readText: (key: string, name: string) => {
      const value = at(key, name);
      return typeof value === "string" ? value : null;
    },
    remove: vi.fn((key: string, name: string) =>
      values.delete(`${key}|${name}`) ? 0 : 2
    ),
    values,
    writeText: vi.fn((key: string, name: string, value: string) => {
      values.set(`${key}|${name}`, value);
      return 0;
    }),
  };
};

const serviceOn = (registry: ReturnType<typeof fakeRegistry>) =>
  createLoginItemService(createWindowsLoginItem(APP, registry, vi.fn()));

describe("createWindowsLoginItem", () => {
  it("writes the quoted launcher path and removes it again", () => {
    const registry = fakeRegistry();
    const service = serviceOn(registry);
    expect(service.status()).toBe("disabled");
    expect(service.setEnabled(true)).toBe("enabled");
    expect(registry.values.get(`${RUN_KEY}|Conch`)).toBe(COMMAND);
    expect(service.setEnabled(false)).toBe("disabled");
    expect(registry.values.size).toBe(0);
  });

  it.each([
    [2, "enabled"],
    [6, "enabled"],
    [3, "requires-approval"],
    [7, "requires-approval"],
  ] as const)("reads the user's startup choice %i as %s", (flag, status) => {
    const registry = fakeRegistry();
    registry.values.set(`${RUN_KEY}|Conch`, COMMAND);
    registry.values.set(`${APPROVED_KEY}|Conch`, Uint8Array.of(flag, 0, 0, 0));
    expect(serviceOn(registry).status()).toBe(status);
  });

  it("never overrides an entry the user turned off", () => {
    const registry = fakeRegistry();
    registry.values.set(`${RUN_KEY}|Conch`, COMMAND);
    registry.values.set(`${APPROVED_KEY}|Conch`, Uint8Array.of(3));
    expect(serviceOn(registry).setEnabled(true)).toBe("requires-approval");
    expect(registry.writeText).not.toHaveBeenCalled();
  });

  it("replaces an entry that points at another copy", () => {
    const registry = fakeRegistry();
    registry.values.set(`${RUN_KEY}|Conch`, String.raw`"D:\old\launcher.exe"`);
    const service = serviceOn(registry);
    expect(service.status()).toBe("disabled");
    expect(service.setEnabled(true)).toBe("enabled");
  });

  it("reports a refusal with the Windows error", () => {
    const registry = fakeRegistry();
    registry.writeText.mockReturnValue(5);
    expect(() => serviceOn(registry).setEnabled(true)).toThrow(
      "Windows refused the change (error 5)."
    );
  });
});

const exists = () => true;

describe("installedApp", () => {
  it("finds the launcher next to the installed bun.exe", () => {
    expect(installedApp(`${BIN}\\bun.exe`, LOCAL, exists)).toStrictEqual(APP);
  });

  it("names other channels", () => {
    const canary = BIN.replace("stable", "canary");
    expect(installedApp(`${canary}\\bun.exe`, LOCAL, exists)?.valueName).toBe(
      "Conch (canary)"
    );
  });

  it.each([
    ["a build folder", String.raw`D:\conch\build\app\bin\bun.exe`, LOCAL],
    ["bun itself", String.raw`${LOCAL}\bun\bun.exe`, LOCAL],
    ["an unknown profile", `${BIN}\\bun.exe`, undefined],
  ])("is null for %s", (_label, bunPath, localAppData) => {
    expect(installedApp(bunPath, localAppData, exists)).toBeNull();
  });

  it("is null when the launcher is missing", () => {
    expect(installedApp(`${BIN}\\bun.exe`, LOCAL, () => false)).toBeNull();
  });
});
