import type { KeyboardEvent } from "react";

import { useCallback } from "react";

import { primaryKey } from "@/lib/key-press";

interface EditorHotkeys {
  onSave: () => void;
  onTest: () => void;
}

export const useSourceEditorHotkeys = ({ onSave, onTest }: EditorHotkeys) =>
  useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented) {
        return;
      }
      const key = primaryKey(event);
      if (key === "s") {
        event.preventDefault();
        onSave();
      } else if (key === "t") {
        event.preventDefault();
        onTest();
      }
    },
    [onSave, onTest]
  );
