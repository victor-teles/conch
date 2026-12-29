import type { KeyboardEvent } from "react";

import { blockBrowserShortcut } from "@/lib/browser-shortcuts";
import { primaryKey } from "@/lib/key-press";

const FOCUSABLE =
  'button:not([disabled]), [href], input, textarea, select, [tabindex="0"]';

const trapTab = (event: KeyboardEvent<HTMLElement>) => {
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE),
  ];
  const [first] = items;
  const last = items.at(-1);
  if (!(first && last)) {
    return;
  }
  const active = document.activeElement;
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
};

interface ConfirmSheetKeys {
  onConfirm: (() => void) | null;
  onClose: () => void;
  onCopy: (() => void) | null;
}

// Esc closes, ⌘↵ confirms, ⌘C copies the outcome, Tab stays inside. Plain
// ↵ is left to the focused button, and the confirm button ignores it.
export const useConfirmSheetHotkeys =
  ({ onConfirm, onClose, onCopy }: ConfirmSheetKeys) =>
  (event: KeyboardEvent<HTMLElement>) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "Tab") {
      trapTab(event);
      return;
    }
    const key = primaryKey(event);
    if (key === "Enter") {
      event.preventDefault();
      onConfirm?.();
      return;
    }
    if (key === "c" && onCopy) {
      event.preventDefault();
      onCopy();
    }
    blockBrowserShortcut(event);
  };
