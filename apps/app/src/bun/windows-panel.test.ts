import { describe, expect, it, vi } from "vitest";

import { withFixedSize } from "./windows-desktop.ts";
import { focusPageWhenReady, setUpWindowsPanel } from "./windows-panel.ts";

const WINDOW = 7n;
const OTHER_APP = 9n;

const fakeWindow = (ptr: number | null = 7) => {
  const ready: (() => void)[] = [];
  return {
    activate: vi.fn(),
    pageIsReady: () => {
      for (const run of ready) {
        run();
      }
    },
    ptr,
    webview: {
      on: (_event: "dom-ready", run: () => void) => {
        ready.push(run);
      },
    },
  };
};

const fakeDesktop = (front: bigint | null = WINDOW) => ({
  fixSize: vi.fn(),
  foreground: () => front,
  setIcon: vi.fn(),
});

describe("focusPageWhenReady", () => {
  it("gives the page the keyboard once it exists", () => {
    const window = fakeWindow();
    focusPageWhenReady(window, fakeDesktop());
    expect(window.activate).not.toHaveBeenCalled();
    window.pageIsReady();
    expect(window.activate).toHaveBeenCalledOnce();
  });

  it.each([OTHER_APP, null])(
    "takes nothing from the app in front (%s)",
    (front) => {
      const window = fakeWindow();
      focusPageWhenReady(window, fakeDesktop(front));
      window.pageIsReady();
      expect(window.activate).not.toHaveBeenCalled();
    }
  );
});

describe("setUpWindowsPanel", () => {
  it("shows the app icon and keeps a board resizable", () => {
    const desktop = fakeDesktop();
    const window = fakeWindow();
    setUpWindowsPanel(window, desktop, {
      iconPath: "app.ico",
      isFixedSize: false,
    });
    expect(desktop.setIcon).toHaveBeenCalledExactlyOnceWith(WINDOW, "app.ico");
    expect(desktop.fixSize).not.toHaveBeenCalled();
    window.pageIsReady();
    expect(window.activate).toHaveBeenCalledOnce();
  });

  it("fixes the size of the Welcome window", () => {
    const desktop = fakeDesktop();
    setUpWindowsPanel(fakeWindow(), desktop, {
      iconPath: "app.ico",
      isFixedSize: true,
    });
    expect(desktop.fixSize).toHaveBeenCalledExactlyOnceWith(WINDOW);
  });

  it("leaves a window alone that is already gone", () => {
    const desktop = fakeDesktop(null);
    setUpWindowsPanel(fakeWindow(null), desktop, {
      iconPath: "app.ico",
      isFixedSize: true,
    });
    expect(desktop.setIcon).not.toHaveBeenCalled();
    expect(desktop.fixSize).not.toHaveBeenCalled();
  });
});

describe("withFixedSize", () => {
  it("drops the resize border and the maximize button only", () => {
    const kept = 0x10_08_00_00n + 0x2_00_00n;
    const removed = 0x4_00_00n + 0x1_00_00n;
    expect(withFixedSize(kept + removed)).toBe(kept);
  });
});
