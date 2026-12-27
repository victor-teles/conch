import {
  CheckIcon,
  CircleStopIcon,
  ClipboardCopyIcon,
  ListOrderedIcon,
  PlayIcon,
  Undo2Icon,
  WandIcon,
} from "lucide-react";

import type { MenuAction } from "@/components/launcher/actions/menu-action";

import { SECOND_KEYS } from "@/components/launcher/actions/menu-action";

export type EditorActionId =
  | "run"
  | "run-all"
  | "stop"
  | "commit"
  | "roll-back"
  | "format"
  | "copy";

export interface EditorAction extends MenuAction {
  id: EditorActionId;
}

interface EditorActionContext {
  isRunning: boolean;
  hasTransaction: boolean;
}

export const editorActions = ({
  isRunning,
  hasTransaction,
}: EditorActionContext): EditorAction[] => {
  const tone = "default" as const;
  return [
    {
      disabled: isRunning,
      icon: PlayIcon,
      id: "run",
      keys: SECOND_KEYS,
      label: "Run Statement",
      tone,
    },
    {
      disabled: isRunning,
      icon: ListOrderedIcon,
      id: "run-all",
      keys: ["⇧", "⌘", "↩"],
      label: "Run All",
      tone,
    },
    {
      disabled: !isRunning,
      icon: CircleStopIcon,
      id: "stop",
      keys: ["⌘", "."],
      label: "Stop",
      tone,
    },
    {
      disabled: isRunning || !hasTransaction,
      icon: CheckIcon,
      id: "commit",
      keys: ["⌘", "S"],
      label: "Commit…",
      tone,
    },
    {
      disabled: isRunning || !hasTransaction,
      icon: Undo2Icon,
      id: "roll-back",
      label: "Roll Back",
      tone,
    },
    {
      icon: WandIcon,
      id: "format",
      keys: ["⇧", "⌘", "F"],
      label: "Format SQL",
      tone,
    },
    { icon: ClipboardCopyIcon, id: "copy", label: "Copy All", tone },
  ];
};

interface ActionKey {
  key: string;
  metaKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

export type EditorKey =
  | { kind: "action"; id: EditorActionId }
  | { kind: "menu" }
  | { kind: "result"; index: number };

const PLAIN: Record<string, EditorKey> = {
  ".": { id: "stop", kind: "action" },
  Enter: { id: "run", kind: "action" },
  k: { kind: "menu" },
  s: { id: "commit", kind: "action" },
};
const SHIFTED: Record<string, EditorKey> = {
  Enter: { id: "run-all", kind: "action" },
  f: { id: "format", kind: "action" },
};

// What a ⌘ key does here, before the editor sees it.
export const editorKey = (event: ActionKey): EditorKey | null => {
  if (!event.metaKey || event.ctrlKey || event.altKey) {
    return null;
  }
  if (event.shiftKey) {
    return SHIFTED[event.key] ?? SHIFTED[event.key.toLowerCase()] ?? null;
  }
  return /^[1-9]$/.test(event.key)
    ? { index: Number(event.key) - 1, kind: "result" }
    : (PLAIN[event.key] ?? null);
};
