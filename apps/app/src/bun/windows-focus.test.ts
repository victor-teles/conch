import { afterEach, describe, expect, it, vi } from "vitest";

import type { WindowHandle } from "./windows-desktop.ts";

import { isTaskbarClass, withoutTaskbarButton } from "./windows-desktop.ts";
import { createFocusReturn } from "./windows-focus.ts";

const EDITOR = 10n;
const BROWSER = 20n;
const LAUNCHER = 30n;
const TASKBAR = 40n;

const fakeDesktop = (start: WindowHandle | null = EDITOR) => {
  const state = { closed: new Set<WindowHandle>(), front: start };
  return {
    focus: vi.fn((handle: WindowHandle) => {
      state.front = handle;
      return true;
    }),
    foreground: () => state.front,
    isOpen: (handle: WindowHandle) => !state.closed.has(handle),
    isOurs: (handle: WindowHandle) => handle === LAUNCHER,
    isTaskbar: (handle: WindowHandle) => handle === TASKBAR,
    state,
  };
};

describe("createFocusReturn", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["hide", "deactivate"] as const)(
    "gives the keyboard back to the app in front before the summon on %s",
    (release) => {
      const desktop = fakeDesktop();
      const focus = createFocusReturn(desktop);
      focus.remember();
      desktop.state.front = LAUNCHER;
      focus[release]();
      expect(desktop.focus).toHaveBeenCalledExactlyOnceWith(EDITOR);
    }
  );

  it("leaves the app the person clicked in front", () => {
    const desktop = fakeDesktop();
    const focus = createFocusReturn(desktop);
    focus.remember();
    desktop.state.front = BROWSER;
    focus.hide();
    expect(desktop.focus).not.toHaveBeenCalled();
  });

  it("keeps the first app when the launcher is shown again while open", () => {
    const desktop = fakeDesktop();
    const focus = createFocusReturn(desktop);
    focus.remember();
    desktop.state.front = LAUNCHER;
    focus.remember();
    focus.hide();
    expect(desktop.focus).toHaveBeenCalledExactlyOnceWith(EDITOR);
  });

  it.each([
    ["the taskbar", TASKBAR],
    ["nothing", null],
  ])("lets Windows choose when %s was in front", (_label, front) => {
    const desktop = fakeDesktop(front);
    const focus = createFocusReturn(desktop);
    focus.remember();
    desktop.state.front = LAUNCHER;
    focus.hide();
    expect(desktop.focus).not.toHaveBeenCalled();
  });

  it("skips a window that closed in the meantime", () => {
    const desktop = fakeDesktop();
    const focus = createFocusReturn(desktop);
    focus.remember();
    desktop.state.front = LAUNCHER;
    desktop.state.closed.add(EDITOR);
    focus.hide();
    expect(desktop.focus).not.toHaveBeenCalled();
  });

  it("says so when Windows refuses", () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    const desktop = fakeDesktop();
    desktop.focus.mockReturnValue(false);
    const focus = createFocusReturn(desktop);
    focus.remember();
    desktop.state.front = LAUNCHER;
    focus.hide();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("window styles", () => {
  it("swaps the taskbar button for a tool window and keeps the rest", () => {
    const topmostWithButton = 0x4_00_08n;
    expect(withoutTaskbarButton(topmostWithButton)).toBe(0x88n);
  });

  it("knows the taskbar and its overflow by class", () => {
    expect(isTaskbarClass("Shell_TrayWnd")).toBeTruthy();
    expect(isTaskbarClass("Notepad")).toBeFalsy();
  });
});
