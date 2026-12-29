import type { KeyboardEvent } from "react";

import { isRemoveShortcut, listStep, primaryKey } from "@/lib/key-press";

import type { HistoryCommands } from "./use-history-commands";

const hasTextSelection = (input: HTMLInputElement): boolean =>
  input.selectionStart !== input.selectionEnd;

interface UseHistoryKeyboardOptions {
  commands: HistoryCommands;
  move: (delta: number) => void;
  onToggleMenu: () => void;
  onToggleScope: () => void;
}

export const useHistoryKeyboard =
  ({
    commands,
    move,
    onToggleMenu,
    onToggleScope,
  }: UseHistoryKeyboardOptions) =>
  (event: KeyboardEvent<HTMLInputElement>) => {
    const delta = listStep(event);
    if (delta !== 0) {
      event.preventDefault();
      move(delta);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      commands.openSelected();
      return;
    }
    if (isRemoveShortcut(event)) {
      event.preventDefault();
      commands.remove();
      return;
    }
    const key = primaryKey(event);
    if (key === "k") {
      event.preventDefault();
      onToggleMenu();
      return;
    }
    if (key === "p") {
      event.preventDefault();
      onToggleScope();
      return;
    }
    if (key === "e") {
      event.preventDefault();
      commands.editSql();
      return;
    }
    if (key === "s") {
      event.preventDefault();
      commands.beginSave();
      return;
    }
    if (key === "c" && !hasTextSelection(event.currentTarget)) {
      event.preventDefault();
      commands.copySql();
    }
  };
