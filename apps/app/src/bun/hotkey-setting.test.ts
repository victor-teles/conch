import { afterEach, describe, expect, it, vi } from "vitest";

import type { HotkeyOwner } from "./hotkey-setting.ts";
import type { HotkeyChange } from "./launcher-hotkey.ts";

import {
  createHotkeySetting,
  NOT_READY_MESSAGE,
  NOT_SAVED_MESSAGE,
} from "./hotkey-setting.ts";

const ownerWith = (change: HotkeyChange) => {
  const held = { accelerator: "Option+Shift+Space" };
  const owner: HotkeyOwner = {
    changeHotkey: vi.fn((accelerator: string) => {
      if (change.ok) {
        held.accelerator = accelerator;
      }
      return change;
    }),
    hotkeyAccelerator: () => held.accelerator,
    pauseHotkey: vi.fn(),
  };
  return { held, owner };
};

const ACCEPTED = { ok: true, registration: "system" } as const;

describe("createHotkeySetting", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers, saves and announces the shortcut in one spelling", async () => {
    const { held, owner } = ownerWith(ACCEPTED);
    const write = vi.fn(async () => {
      await Promise.resolve();
    });
    const announce = vi.fn();
    const setting = createHotkeySetting({
      announce,
      owner: () => owner,
      write,
    });
    await expect(setting.set("ctrl+alt+k")).resolves.toStrictEqual({
      accelerator: "Control+Option+K",
      ok: true,
    });
    expect(held.accelerator).toBe("Control+Option+K");
    expect(write).toHaveBeenCalledWith("Control+Option+K");
    expect(announce).toHaveBeenCalledWith("Control+Option+K");
  });

  it("refuses Spotlight's shortcut without touching the hotkey", async () => {
    vi.spyOn(process, "platform", "get").mockReturnValue("darwin");
    const { owner } = ownerWith(ACCEPTED);
    const write = vi.fn();
    const setting = createHotkeySetting({
      announce: vi.fn(),
      owner: () => owner,
      write,
    });
    await expect(setting.set("Command+Space")).resolves.toStrictEqual({
      message: "That shortcut belongs to Spotlight. Choose another.",
      ok: false,
    });
    expect(owner.changeHotkey).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("passes on a refusal from macOS and saves nothing", async () => {
    const refused = { message: "Taken.", ok: false } as const;
    const { owner } = ownerWith(refused);
    const write = vi.fn();
    const setting = createHotkeySetting({
      announce: vi.fn(),
      owner: () => owner,
      write,
    });
    await expect(setting.set("Control+Option+K")).resolves.toStrictEqual(
      refused
    );
    expect(write).not.toHaveBeenCalled();
  });

  it("puts the old shortcut back when it can't be saved", async () => {
    const { held, owner } = ownerWith(ACCEPTED);
    const announce = vi.fn();
    const setting = createHotkeySetting({
      announce,
      owner: () => owner,
      write: vi.fn().mockRejectedValue(new Error("disk full")),
    });
    vi.spyOn(console, "error").mockImplementation(vi.fn());
    await expect(setting.set("Control+Option+K")).resolves.toStrictEqual({
      message: NOT_SAVED_MESSAGE,
      ok: false,
    });
    expect(owner.changeHotkey).toHaveBeenLastCalledWith("Option+Shift+Space");
    expect(held.accelerator).toBe("Option+Shift+Space");
    expect(announce).not.toHaveBeenCalled();
  });

  it("says so before the launcher exists", async () => {
    const setting = createHotkeySetting({
      announce: vi.fn(),
      owner: () => null,
      write: vi.fn(),
    });
    await expect(setting.set("Control+Option+K")).resolves.toStrictEqual({
      message: NOT_READY_MESSAGE,
      ok: false,
    });
  });

  it("pauses only for a boolean", () => {
    const { owner } = ownerWith(ACCEPTED);
    const setting = createHotkeySetting({
      announce: vi.fn(),
      owner: () => owner,
      write: vi.fn(),
    });
    setting.pause(true);
    expect(owner.pauseHotkey).toHaveBeenCalledWith(true);
    expect(() => setting.pause("yes")).toThrow(/expected boolean/iu);
  });
});
