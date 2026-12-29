import { afterEach, describe, expect, it, vi } from "vitest";

import type { Rect } from "./launcher-geometry.ts";
import type { LauncherWindow } from "./launcher-shell.ts";

import {
  createWindowsLauncherShell,
  plainLauncherShell,
} from "./launcher-shell.ts";

const FRAME: Rect = { height: 64, width: 800, x: 100, y: 50 };

const fakeWindow = (rescaleFirst = false) => {
  const calls: string[] = [];
  const handlers = new Map<string, (event: unknown) => void>();
  const state = { frame: FRAME, moves: 0 };
  const window: LauncherWindow = {
    activate: () => calls.push("activate"),
    getFrame: () => state.frame,
    hide: () => calls.push("hide"),
    on: (event, handler) => handlers.set(event, handler),
    ptr: 7,
    setFrame: (x, y, width, height) => {
      state.moves += 1;
      const scale = rescaleFirst && state.moves === 1 ? 1.5 : 1;
      state.frame = { height: height * scale, width: width * scale, x, y };
    },
    webview: {
      on: (event, handler) => handlers.set(event, handler),
    },
  };
  return { calls, handlers, state, window };
};

const fakeDesktop = (front: bigint | null = 7n) => ({
  foreground: vi.fn(() => front),
  hideFromTaskbar: vi.fn(),
});

describe("plainLauncherShell", () => {
  it("hides first, then releases the focus, as macOS needs", () => {
    const { calls, window } = fakeWindow();
    plainLauncherShell.hide(window, () => calls.push("release"));
    expect(calls).toStrictEqual(["hide", "release"]);
  });

  it("sets the frame once and trusts every blur", () => {
    const { handlers, state, window } = fakeWindow(true);
    plainLauncherShell.adopt(window, vi.fn());
    plainLauncherShell.place(window, FRAME);
    plainLauncherShell.summoned(window);
    expect(state.moves).toBe(1);
    expect(handlers.size).toBe(0);
    expect(plainLauncherShell.hasLostFocus(window)).toBeTruthy();
    expect(plainLauncherShell.createsHidden).toBeFalsy();
  });
});

describe("createWindowsLauncherShell", () => {
  afterEach(() => vi.restoreAllMocks());

  it("gives the page the keyboard at a launch that shows the launcher", () => {
    const { calls, handlers, window } = fakeWindow();
    createWindowsLauncherShell(fakeDesktop()).adopt(window, vi.fn());
    handlers.get("dom-ready")?.({});
    expect(calls).toStrictEqual(["activate"]);
  });

  it("releases the focus while the launcher still holds it", () => {
    const { calls, window } = fakeWindow();
    createWindowsLauncherShell(fakeDesktop()).hide(window, () =>
      calls.push("release")
    );
    expect(calls).toStrictEqual(["release", "hide"]);
  });

  it("takes the window off the taskbar and refuses Alt+F4", () => {
    const { handlers, window } = fakeWindow();
    const desktop = fakeDesktop();
    const onCloseRefused = vi.fn();
    createWindowsLauncherShell(desktop).adopt(window, onCloseRefused);
    expect(desktop.hideFromTaskbar).toHaveBeenCalledExactlyOnceWith(7n);

    const event = { response: undefined };
    handlers.get("will-close")?.(event);
    expect(event.response).toStrictEqual({ allow: false });
    expect(onCloseRefused).toHaveBeenCalledOnce();
  });

  it("sets the frame again after a display with another scale resized it", () => {
    const { state, window } = fakeWindow(true);
    createWindowsLauncherShell(fakeDesktop()).place(window, FRAME);
    expect(state).toStrictEqual({ frame: FRAME, moves: 2 });
  });

  it("sets the frame once on a display with the same scale", () => {
    const { state, window } = fakeWindow();
    createWindowsLauncherShell(fakeDesktop()).place(window, FRAME);
    expect(state.moves).toBe(1);
  });

  it("ignores a late blur while the launcher is in front", () => {
    const { window } = fakeWindow();
    const shell = (front: bigint | null) =>
      createWindowsLauncherShell(fakeDesktop(front));
    expect(shell(7n).hasLostFocus(window)).toBeFalsy();
    expect(shell(9n).hasLostFocus(window)).toBeTruthy();
    expect(shell(null).hasLostFocus(window)).toBeTruthy();
    expect(createWindowsLauncherShell(null).hasLostFocus(window)).toBeTruthy();
  });

  it("logs a summon that did not get the keyboard", () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    const { window } = fakeWindow();
    createWindowsLauncherShell(fakeDesktop(7n)).summoned(window);
    createWindowsLauncherShell(null).summoned(window);
    expect(warn).not.toHaveBeenCalled();
    createWindowsLauncherShell(fakeDesktop(9n)).summoned(window);
    expect(warn).toHaveBeenCalledOnce();
  });
});
