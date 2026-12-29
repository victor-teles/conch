import type { KeyboardEvent } from "react";

import { useCallback } from "react";

import { primaryKey } from "@/lib/key-press";

interface DraftHotkeys {
  onPreview: () => void;
  onSave: () => void;
  onRun: (() => void) | null;
}

export const useSourceDraftHotkeys = ({
  onPreview,
  onSave,
  onRun,
}: DraftHotkeys) =>
  useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented) {
        return;
      }
      if (event.key === "Enter" && event.altKey && onRun) {
        event.preventDefault();
        onRun();
      } else if (primaryKey(event) === "Enter") {
        event.preventDefault();
        onPreview();
      } else if (primaryKey(event) === "s") {
        event.preventDefault();
        onSave();
      }
    },
    [onPreview, onRun, onSave]
  );
