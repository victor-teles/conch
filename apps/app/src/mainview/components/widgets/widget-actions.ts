import {
  CopyPlusIcon,
  LayoutGridIcon,
  LinkIcon,
  ListChecksIcon,
  PencilIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from "lucide-react";

import type { MenuAction } from "@/components/launcher/actions/menu-action";
import type {
  ExportActionId,
  ResultContext,
} from "@/components/result-actions/result-actions";
import type {
  WatchAction,
  WatchActionId,
} from "@/components/watches/watch-actions";

import { exportActions } from "@/components/result-actions/result-actions";

export type WidgetActionId =
  | ExportActionId
  | WatchActionId
  | "edit-inputs"
  | "rename"
  | "duplicate"
  | "delete"
  | "add-to-board"
  | "copy-link"
  | "add-action"
  | "manage-actions";

export interface WidgetAction extends MenuAction {
  id: WidgetActionId;
}

export type ActionAuthoring = "offered" | "hidden";

const authoringActions: WidgetAction[] = [
  { icon: PlusIcon, id: "add-action", label: "Add Action…", tone: "default" },
  {
    icon: ListChecksIcon,
    id: "manage-actions",
    label: "Manage Actions…",
    tone: "default",
  },
];

export const widgetActions = (
  context: ResultContext,
  watching: readonly WatchAction[] = [],
  authoring: ActionAuthoring = "offered"
): WidgetAction[] => [
  ...exportActions(context),
  {
    icon: LinkIcon,
    id: "copy-link",
    label: "Copy Link with Inputs",
    tone: "default",
  },
  {
    icon: SlidersHorizontalIcon,
    id: "edit-inputs",
    label: "Edit Inputs",
    tone: "default",
  },
  ...(authoring === "offered" ? authoringActions : []),
  { icon: PencilIcon, id: "rename", label: "Rename", tone: "default" },
  { icon: CopyPlusIcon, id: "duplicate", label: "Duplicate", tone: "default" },
  {
    icon: LayoutGridIcon,
    id: "add-to-board",
    label: "Add to Board",
    tone: "default",
  },
  ...watching,
  { icon: Trash2Icon, id: "delete", label: "Delete", tone: "destructive" },
];
