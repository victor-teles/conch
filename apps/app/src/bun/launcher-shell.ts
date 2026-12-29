import type { Rect } from "./launcher-geometry.ts";
import type { WindowHandle, WindowsDesktop } from "./windows-desktop.ts";
import type { PageWindow } from "./windows-panel.ts";

import { focusPageWhenReady } from "./windows-panel.ts";

export interface LauncherWindow extends PageWindow {
  getFrame(): Rect;
  setFrame(x: number, y: number, width: number, height: number): void;
  hide(): void;
  on(event: string, handler: (event: unknown) => void): void;
}

// What the launcher window needs done differently per system.
export interface LauncherShell {
  // True when the window must be set up before it is first seen.
  readonly createsHidden: boolean;
  adopt(window: LauncherWindow, onCloseRefused: () => void): void;
  place(window: LauncherWindow, frame: Rect): void;
  summoned(window: LauncherWindow): void;
  hide(window: LauncherWindow, releaseFocus: () => void): void;
  hasLostFocus(window: LauncherWindow): boolean;
}

const setFrame = (window: LauncherWindow, frame: Rect): void => {
  window.setFrame(frame.x, frame.y, frame.width, frame.height);
};

const nothing = (): void => undefined;

export const plainLauncherShell: LauncherShell = {
  adopt: nothing,
  createsHidden: false,
  hasLostFocus: () => true,
  hide: (window, releaseFocus) => {
    window.hide();
    releaseFocus();
  },
  place: setFrame,
  summoned: nothing,
};

const handleOf = (window: LauncherWindow): WindowHandle | null =>
  window.ptr === null ? null : BigInt(window.ptr);

const refuseClose = (event: unknown): void => {
  if (typeof event === "object" && event !== null) {
    Object.assign(event, { response: { allow: false } });
  }
};

type LauncherDesktop = Pick<WindowsDesktop, "foreground" | "hideFromTaskbar">;

const sameSize = (a: Rect, b: Rect): boolean =>
  Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1;

export const createWindowsLauncherShell = (
  desktop: LauncherDesktop | null
): LauncherShell => {
  const isInFront = (window: LauncherWindow): boolean => {
    const handle = handleOf(window);
    return handle !== null && desktop?.foreground() === handle;
  };
  return {
    adopt: (window, onCloseRefused) => {
      const handle = handleOf(window);
      if (handle !== null) {
        desktop?.hideFromTaskbar(handle);
      }
      if (desktop) {
        focusPageWhenReady(window, desktop);
      }
      // Alt+F4 would close the only window that keeps the app alive.
      window.on("will-close", (event) => {
        refuseClose(event);
        onCloseRefused();
      });
    },
    createsHidden: true,
    // A blur that waited behind a dialog arrives after the launcher is back in
    // front.
    hasLostFocus: (window) => !isInFront(window),
    // Only the app that holds the foreground may hand it over, so the focus
    // goes back before the window hides.
    hide: (window, releaseFocus) => {
      releaseFocus();
      window.hide();
    },
    // Moving to a display with another scale makes Windows resize the window
    // once more; the second call lands on the right scale.
    place: (window, frame) => {
      setFrame(window, frame);
      if (!sameSize(window.getFrame(), frame)) {
        setFrame(window, frame);
      }
    },
    summoned: (window) => {
      if (desktop && !isInFront(window)) {
        console.warn("[launcher] shown, but Windows kept the focus elsewhere");
      }
    },
  };
};
