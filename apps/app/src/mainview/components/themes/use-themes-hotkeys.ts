import type { KeyboardEvent } from "react";

import { hasPrimary, isRemoveShortcut, primaryKey } from "@/lib/key-press";

import type { ThemeActionId } from "./theme-actions";

interface UseThemesHotkeysOptions {
  move: (delta: number) => void;
  run: (id: ThemeActionId) => void;
  openMenu: () => void;
}

const STEPS: Partial<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

const PRIMARY_ACTIONS: Partial<Record<string, ThemeActionId>> = {
  e: "edit",
  n: "new",
  o: "import",
};

const actionOf = (event: KeyboardEvent): ThemeActionId | null => {
  if (event.key === "Enter" && !hasPrimary(event)) {
    return "use";
  }
  if (isRemoveShortcut(event)) {
    return "delete";
  }
  return PRIMARY_ACTIONS[primaryKey(event) ?? ""] ?? null;
};

export const useThemesHotkeys =
  ({ move, run, openMenu }: UseThemesHotkeysOptions) =>
  (event: KeyboardEvent<HTMLInputElement>) => {
    const step = STEPS[event.key];
    if (step !== undefined) {
      event.preventDefault();
      move(step);
      return;
    }
    if (primaryKey(event) === "k") {
      event.preventDefault();
      openMenu();
      return;
    }
    const action = actionOf(event);
    if (action) {
      event.preventDefault();
      run(action);
    }
  };
