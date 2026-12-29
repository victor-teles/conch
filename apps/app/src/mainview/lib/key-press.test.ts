import { beforeEach, describe, expect, it } from "vitest";

import type { HeldModifiers } from "./key-press";

import {
  hasOnlyPrimary,
  hasPrimary,
  isDeleteShortcut,
  isRemoveShortcut,
  listStep,
  primaryKey,
} from "./key-press";
import { setPlatform } from "./platform";

const press = (key: string, held: Partial<HeldModifiers> = {}) => ({
  altKey: false,
  ctrlKey: false,
  key,
  metaKey: false,
  shiftKey: false,
  ...held,
});

const META = { metaKey: true };
const CTRL = { ctrlKey: true };
const ALT_GR = { altKey: true, ctrlKey: true };
const CTRL_SHIFT = { ctrlKey: true, shiftKey: true };

describe("key presses on macOS", () => {
  it("takes ⌘ as the primary modifier", () => {
    expect(primaryKey(press("k", META))).toBe("k");
    expect(primaryKey(press("K", META))).toBe("K");
    expect(primaryKey(press("k", CTRL))).toBeNull();
  });

  it("tells ⌘ alone from ⌘ with another modifier", () => {
    expect(hasPrimary(press("k", { ...META, ...CTRL }))).toBeTruthy();
    expect(hasOnlyPrimary(press("k", { ...META, ...CTRL }))).toBeFalsy();
    expect(hasOnlyPrimary(press("k", META))).toBeTruthy();
  });

  it("removes with ⌃X and deletes with ⌘⌫", () => {
    expect(isRemoveShortcut(press("x", CTRL))).toBeTruthy();
    expect(isRemoveShortcut(press("x", META))).toBeFalsy();
    expect(isDeleteShortcut(press("Backspace", META))).toBeTruthy();
    expect(isDeleteShortcut(press("x", CTRL_SHIFT))).toBeFalsy();
  });

  it("moves with the arrows, ⌃N and ⌃P", () => {
    expect(listStep(press("ArrowDown"))).toBe(1);
    expect(listStep(press("ArrowUp"))).toBe(-1);
    expect(listStep(press("n", CTRL))).toBe(1);
    expect(listStep(press("p", CTRL))).toBe(-1);
    expect(listStep(press("n"))).toBe(0);
  });
});

describe.each(["windows", "linux"] as const)(
  "key presses on %s",
  (platform) => {
    beforeEach(() => setPlatform(platform));

    it("takes Ctrl as the primary modifier", () => {
      expect(primaryKey(press("k", CTRL))).toBe("k");
      expect(primaryKey(press("k", META))).toBeNull();
      expect(primaryKey(press("k", { ...META, ...CTRL }))).toBeNull();
      expect(hasOnlyPrimary(press("k", CTRL))).toBeTruthy();
    });

    it("never reads AltGr as Ctrl", () => {
      expect(primaryKey(press("€", ALT_GR))).toBeNull();
      expect(
        isRemoveShortcut(press("x", { ...ALT_GR, shiftKey: true }))
      ).toBeFalsy();
    });

    it("ignores Caps Lock but keeps Shift", () => {
      expect(primaryKey(press("K", CTRL))).toBe("k");
      expect(primaryKey(press("K", CTRL_SHIFT))).toBe("K");
      expect(primaryKey(press("Enter", CTRL))).toBe("Enter");
    });

    it("removes and deletes with Ctrl+Shift+X, never with cut", () => {
      for (const isRemoval of [isRemoveShortcut, isDeleteShortcut]) {
        expect(isRemoval(press("X", CTRL_SHIFT))).toBeTruthy();
        expect(isRemoval(press("x", CTRL_SHIFT))).toBeTruthy();
        expect(isRemoval(press("x", CTRL))).toBeFalsy();
        expect(isRemoval(press("Backspace", CTRL))).toBeFalsy();
      }
    });

    it("moves with the arrows only", () => {
      expect(listStep(press("ArrowDown"))).toBe(1);
      expect(listStep(press("ArrowUp"))).toBe(-1);
      expect(listStep(press("n", CTRL))).toBe(0);
      expect(listStep(press("p", CTRL))).toBe(0);
    });
  }
);
