import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { guardBrowserShortcuts } from "./browser-shortcuts";
import { setPlatform } from "./platform";

const press = (key: string, held: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
    ...held,
  });
  document.body.dispatchEvent(event);
  return event;
};

const CTRL = { ctrlKey: true };

describe("guardBrowserShortcuts", () => {
  const cleanups: (() => void)[] = [];

  beforeEach(() => {
    setPlatform("windows");
    cleanups.push(guardBrowserShortcuts(window));
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
  });

  it.each([
    ["r", CTRL],
    ["R", { ctrlKey: true, shiftKey: true }],
    ["p", CTRL],
    ["f", CTRL],
    ["j", CTRL],
    ["F5", {}],
    ["ArrowLeft", { altKey: true }],
  ])("stops the browser from acting on %s with %o", (key, held) => {
    expect(press(key, held).defaultPrevented).toBeTruthy();
  });

  it.each([
    ["x", CTRL],
    ["c", CTRL],
    ["v", CTRL],
    ["z", CTRL],
    ["r", {}],
    ["ArrowLeft", {}],
    ["p", { altKey: true, ctrlKey: true }],
  ])("leaves %s with %o to the field", (key, held) => {
    expect(press(key, held).defaultPrevented).toBeFalsy();
  });

  it("runs after shortcuts added later, so they still see the key", () => {
    const seen = vi.fn<(prevented: boolean) => void>();
    const refresh = (event: KeyboardEvent) => seen(event.defaultPrevented);
    press("r", CTRL);
    window.addEventListener("keydown", refresh);
    press("r", CTRL);
    window.removeEventListener("keydown", refresh);
    expect(seen).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("stops once removed, and never acts on macOS", () => {
    setPlatform("mac");
    expect(press("r", CTRL).defaultPrevented).toBeFalsy();
    setPlatform("windows");
    cleanups.pop()?.();
    expect(press("r", CTRL).defaultPrevented).toBeFalsy();
  });
});
