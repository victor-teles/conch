import type { KeyboardEvent } from "react";

import { primaryKey } from "@/lib/key-press";

interface EditorKeys {
  onSubmit: () => void;
  onSuggest: () => void;
}

// ⌘↵ goes on (review for writes, save otherwise); ⌘⇧S asks for a draft.
export const useActionEditorHotkeys =
  ({ onSubmit, onSuggest }: EditorKeys) =>
  (event: KeyboardEvent<HTMLElement>) => {
    const key = primaryKey(event);
    if (key === "Enter") {
      event.preventDefault();
      onSubmit();
    } else if (event.shiftKey && key?.toLowerCase() === "s") {
      event.preventDefault();
      onSuggest();
    }
  };
