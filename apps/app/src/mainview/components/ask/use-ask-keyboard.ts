import type { KeyboardEvent } from "react";

import { useCallback } from "react";

import type { CardViewKind } from "@/lib/card-data";

import { primaryKey } from "@/lib/key-press";

interface UseAskKeyboardOptions {
  busy: boolean;
  views: readonly CardViewKind[];
  onCancel: () => void;
  onCopySql: () => void;
  onEditSql: (() => void) | null;
  onToggleSql: () => void;
  onSelectView: (view: CardViewKind) => void;
  onSave: () => void;
  onFindInputs: () => void;
  onToggleActions: () => void;
  onToggleDrill: () => void;
}

const hasTextSelection = (target: EventTarget): boolean => {
  if (target instanceof HTMLInputElement) {
    return target.selectionStart !== target.selectionEnd;
  }
  return (window.getSelection()?.toString() ?? "") !== "";
};

export const useAskKeyboard = ({
  busy,
  views,
  onCancel,
  onCopySql,
  onEditSql,
  onToggleSql,
  onSelectView,
  onSave,
  onFindInputs,
  onToggleActions,
  onToggleDrill,
}: UseAskKeyboardOptions) =>
  useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented) {
        return;
      }
      if (event.key === "Escape" && busy) {
        event.preventDefault();
        onCancel();
        return;
      }
      const key = primaryKey(event);
      if (key === null) {
        return;
      }
      if (key === "c" && !hasTextSelection(event.target)) {
        event.preventDefault();
        onCopySql();
        return;
      }
      if (key.toLowerCase() === "s") {
        event.preventDefault();
        if (event.shiftKey) {
          onFindInputs();
        } else {
          onSave();
        }
        return;
      }
      if (key === "k") {
        event.preventDefault();
        onToggleActions();
        return;
      }
      if (key.toLowerCase() === "e" && event.shiftKey) {
        event.preventDefault();
        onEditSql?.();
        return;
      }
      if (key === "e") {
        event.preventDefault();
        onToggleSql();
        return;
      }
      if (key === "d") {
        event.preventDefault();
        onToggleDrill();
        return;
      }
      const view = views[Number(key) - 1];
      if (view) {
        event.preventDefault();
        onSelectView(view);
      }
    },
    [
      busy,
      onCancel,
      onCopySql,
      onEditSql,
      onFindInputs,
      onSave,
      onSelectView,
      onToggleActions,
      onToggleDrill,
      onToggleSql,
      views,
    ]
  );
