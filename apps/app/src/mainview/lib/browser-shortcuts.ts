import type { KeyPress } from "./key-press";

import { hasPrimary } from "./key-press";
import { isMac } from "./platform";

interface CancelableKeyPress extends KeyPress {
  defaultPrevented: boolean;
  preventDefault: () => void;
}

// Find, find next, downloads, new window, open, print, reload, save, source.
const PRIMARY_KEYS = new Set("fgjnoprsu");
const PLAIN_KEYS = new Set([
  "BrowserBack",
  "BrowserForward",
  "BrowserRefresh",
  "F3",
  "F5",
  "F7",
]);
const HISTORY_KEYS = new Set(["ArrowLeft", "ArrowRight"]);

const isBrowserShortcut = (event: KeyPress): boolean =>
  PLAIN_KEYS.has(event.key) ||
  (Boolean(event.altKey) && HISTORY_KEYS.has(event.key)) ||
  (hasPrimary(event) && PRIMARY_KEYS.has(event.key.toLowerCase()));

// WebView2 keeps the browser's own shortcuts, so a stray Ctrl+R would reload
// the panel and lose what is in it.
export const blockBrowserShortcut = (event: CancelableKeyPress): void => {
  if (!(isMac() || event.defaultPrevented) && isBrowserShortcut(event)) {
    event.preventDefault();
  }
};

// Every key moves the guard to the end of the window's listeners: handlers
// skip a prevented event, so it has to run after all of them.
export const guardBrowserShortcuts = (target: Window): (() => void) => {
  const moveLast = () => {
    target.removeEventListener("keydown", blockBrowserShortcut);
    target.addEventListener("keydown", blockBrowserShortcut);
  };
  target.addEventListener("keydown", moveLast, true);
  return () => {
    target.removeEventListener("keydown", moveLast, true);
    target.removeEventListener("keydown", blockBrowserShortcut);
  };
};
