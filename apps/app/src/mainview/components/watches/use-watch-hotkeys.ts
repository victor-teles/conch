import type { KeyboardEvent } from "react";

import { useCallback } from "react";

import { isDeleteShortcut, primaryKey } from "@/lib/key-press";

interface UseWatchHotkeysOptions {
  onSave: () => void;
  onStop: (() => void) | null;
}

export const useWatchHotkeys = ({ onSave, onStop }: UseWatchHotkeysOptions) =>
  useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (primaryKey(event) === "Enter") {
        event.preventDefault();
        onSave();
      } else if (isDeleteShortcut(event) && onStop) {
        event.preventDefault();
        onStop();
      }
    },
    [onSave, onStop]
  );
