import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BracesIcon,
  CircleSlashIcon,
  ClipboardCopyIcon,
  ListFilterIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SaveIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";

import type { MenuAction } from "@/components/launcher/actions/menu-action";
import type { KeyPress } from "@/lib/key-press";

import { PRIMARY_KEYS } from "@/components/launcher/actions/menu-action";
import { hasOnlyPrimary, isRemoveShortcut, primaryKey } from "@/lib/key-press";

export type TableActionId =
  | "edit"
  | "save"
  | "undo"
  | "set-null"
  | "add-row"
  | "toggle-delete"
  | "copy-value"
  | "copy-row"
  | "filter"
  | "next-page"
  | "previous-page"
  | "reload";

export interface TableAction extends MenuAction {
  id: TableActionId;
}

export interface TableActionContext {
  editable: boolean;
  hasRow: boolean;
  rowDeleted: boolean;
  unsaved: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export const tableActions = ({
  editable,
  hasRow,
  rowDeleted,
  unsaved,
  hasNext,
  hasPrevious,
}: TableActionContext): TableAction[] => {
  const tone = "default" as const;
  const changes: TableAction[] = [
    {
      disabled: !hasRow,
      icon: PencilIcon,
      id: "edit",
      keys: PRIMARY_KEYS,
      label: "Edit Cell",
      tone,
    },
    {
      disabled: unsaved === 0,
      icon: SaveIcon,
      id: "save",
      keys: ["⌘", "S"],
      label: "Review and Save",
      tone,
    },
    {
      disabled: unsaved === 0,
      icon: Undo2Icon,
      id: "undo",
      keys: ["⌘", "Z"],
      label: "Undo",
      tone,
    },
    {
      disabled: !hasRow,
      icon: CircleSlashIcon,
      id: "set-null",
      keys: ["⌫"],
      label: "Set to NULL",
      tone,
    },
    {
      icon: PlusIcon,
      id: "add-row",
      keys: ["⌘", "N"],
      label: "Add Row",
      tone,
    },
    {
      disabled: !hasRow,
      icon: Trash2Icon,
      id: "toggle-delete",
      keys: ["⌘", "⌫"],
      label: rowDeleted ? "Keep Row" : "Delete Row",
      tone,
    },
  ];
  return [
    ...(editable ? changes : []),
    {
      disabled: !hasRow,
      icon: ClipboardCopyIcon,
      id: "copy-value",
      keys: ["⌘", "C"],
      label: "Copy Value",
      tone,
    },
    {
      disabled: !hasRow,
      icon: BracesIcon,
      id: "copy-row",
      keys: ["⇧", "⌘", "C"],
      label: "Copy Row as JSON",
      tone,
    },
    {
      icon: ListFilterIcon,
      id: "filter",
      keys: ["⌘", "F"],
      label: "Filter Rows",
      tone,
    },
    {
      disabled: !hasNext,
      icon: ArrowRightIcon,
      id: "next-page",
      keys: ["⌘", "]"],
      label: "Next Page",
      tone,
    },
    {
      disabled: !hasPrevious,
      icon: ArrowLeftIcon,
      id: "previous-page",
      keys: ["⌘", "["],
      label: "Previous Page",
      tone,
    },
    {
      icon: RefreshCwIcon,
      id: "reload",
      keys: ["⌘", "R"],
      label: "Reload",
      tone,
    },
  ];
};

const COMMANDS: Record<string, TableActionId> = {
  Backspace: "toggle-delete",
  "[": "previous-page",
  "]": "next-page",
  c: "copy-value",
  f: "filter",
  n: "add-row",
  r: "reload",
  s: "save",
  z: "undo",
};

const shiftedAction = (event: KeyPress): TableActionId | null => {
  if (isRemoveShortcut(event)) {
    return "toggle-delete";
  }
  return event.key.toLowerCase() === "c" ? "copy-row" : null;
};

// The action a key runs on the grid, or null when the key means nothing.
export const actionForKey = (event: KeyPress): TableActionId | null => {
  const key = primaryKey(event);
  if (key !== null && hasOnlyPrimary(event)) {
    return event.shiftKey ? shiftedAction(event) : (COMMANDS[key] ?? null);
  }
  if (event.metaKey || event.ctrlKey || event.altKey) {
    return null;
  }
  if (event.key === "Enter") {
    return "edit";
  }
  return event.key === "Backspace" ? "set-null" : null;
};

// A character that starts typing over the cell. Space stays free, so a stray
// one never blanks a value.
export const typedCharacter = (event: KeyPress): string | null =>
  event.key.length === 1 &&
  event.key !== " " &&
  !(event.metaKey || event.ctrlKey || event.altKey)
    ? event.key
    : null;
