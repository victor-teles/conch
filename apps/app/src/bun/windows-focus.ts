import type { AppActivation } from "./app-hide-native.ts";
import type { WindowHandle, WindowsDesktop } from "./windows-desktop.ts";

export interface FocusReturn extends AppActivation {
  remember(): void;
}

type ForegroundPort = Pick<
  WindowsDesktop,
  "focus" | "foreground" | "isOpen" | "isOurs" | "isTaskbar"
>;

// Windows has no "hide the app": the window that had the keyboard before the
// launcher showed gets it back. Nothing is given back once the person has
// already moved to another app.
export const createFocusReturn = (desktop: ForegroundPort): FocusReturn => {
  let previous: WindowHandle | null = null;

  const giveBack = (): void => {
    const target = previous;
    previous = null;
    const current = desktop.foreground();
    if (current !== null && !desktop.isOurs(current)) {
      return;
    }
    if (target === null || !desktop.isOpen(target)) {
      return;
    }
    if (!desktop.focus(target)) {
      console.warn("[launcher] Windows refused to give the focus back");
    }
  };

  return {
    deactivate: giveBack,
    hide: giveBack,
    // One of our own windows in front changes nothing: boards return by key.
    remember: () => {
      const current = desktop.foreground();
      if (current !== null && desktop.isOurs(current)) {
        return;
      }
      previous =
        current === null || desktop.isTaskbar(current) ? null : current;
    },
  };
};
