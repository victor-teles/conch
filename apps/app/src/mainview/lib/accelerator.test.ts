import { describe, expect, it } from "vitest";

import type { KeyChord } from "./accelerator";

import { matchesAccelerator } from "./accelerator";
import { setPlatform } from "./platform";

const chord = (code: string, modifiers: Partial<KeyChord> = {}): KeyChord => ({
  altKey: false,
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...modifiers,
});

describe("matchesAccelerator", () => {
  it("matches the default launcher hotkey by key code", () => {
    expect(
      matchesAccelerator(
        chord("Space", { altKey: true, shiftKey: true }),
        "Option+Shift+Space"
      )
    ).toBeTruthy();
  });

  it("requires the exact modifiers", () => {
    expect(
      matchesAccelerator(chord("Space", { altKey: true }), "Option+Shift+Space")
    ).toBeFalsy();
    expect(
      matchesAccelerator(
        chord("Space", { altKey: true, metaKey: true, shiftKey: true }),
        "Option+Shift+Space"
      )
    ).toBeFalsy();
  });

  it("understands letters, digits and modifier aliases", () => {
    expect(
      matchesAccelerator(chord("KeyK", { metaKey: true }), "CommandOrControl+K")
    ).toBeTruthy();
    expect(
      matchesAccelerator(chord("Digit1", { ctrlKey: true }), "Ctrl+1")
    ).toBeTruthy();
    expect(matchesAccelerator(chord("KeyK"), "")).toBeFalsy();
  });
});

describe("matchesAccelerator off macOS", () => {
  it("reads CommandOrControl as Ctrl and Command as the Windows key", () => {
    setPlatform("windows");
    expect(
      matchesAccelerator(chord("KeyK", { ctrlKey: true }), "CommandOrControl+K")
    ).toBeTruthy();
    expect(
      matchesAccelerator(chord("KeyK", { metaKey: true }), "CommandOrControl+K")
    ).toBeFalsy();
    expect(
      matchesAccelerator(chord("KeyK", { metaKey: true }), "Command+K")
    ).toBeTruthy();
  });
});
