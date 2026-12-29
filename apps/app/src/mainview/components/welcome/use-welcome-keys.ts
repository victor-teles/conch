import { useEffect, useEffectEvent } from "react";

import { matchesAccelerator } from "@/lib/accelerator";
import { primaryKey } from "@/lib/key-press";

// ↵ already means something to these, so it stays theirs.
const OWNS_ENTER =
  "input, textarea, select, button, a[href], [role=button], [role=radio], [role=option], [role=combobox], [contenteditable=true]";
const TEXT_FIELD = "input, textarea, [contenteditable=true]";

const targetMatches = (event: KeyboardEvent, selector: string): boolean =>
  event.target instanceof Element && event.target.closest(selector) !== null;

const isBack = (event: KeyboardEvent): boolean =>
  primaryKey(event) === "[" ||
  (event.altKey &&
    event.key === "ArrowLeft" &&
    !targetMatches(event, TEXT_FIELD));

interface UseWelcomeKeysOptions {
  canGoBack: boolean;
  launcherHotkey: string | null;
  onBack: () => void;
  onLauncher: () => void;
  onPrimary: () => void;
}

// Esc does nothing here, so a stray press never ends setup.
export const useWelcomeKeys = ({
  canGoBack,
  launcherHotkey,
  onBack,
  onLauncher,
  onPrimary,
}: UseWelcomeKeysOptions) => {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) {
      return;
    }
    // The global shortcut never fires while this window is active.
    if (launcherHotkey && matchesAccelerator(event, launcherHotkey)) {
      event.preventDefault();
      onLauncher();
      return;
    }
    if (isBack(event)) {
      if (canGoBack) {
        event.preventDefault();
        onBack();
      }
      return;
    }
    const plainEnter =
      event.key === "Enter" &&
      !(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey);
    if (plainEnter && !targetMatches(event, OWNS_ENTER)) {
      event.preventDefault();
      onPrimary();
    }
  });

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
};
