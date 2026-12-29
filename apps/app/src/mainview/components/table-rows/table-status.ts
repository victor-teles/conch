import type { TableEditing, TablePage } from "@/lib/ipc";

import { keyText } from "@/lib/key-labels";

import type { TablePageState } from "./use-table-page";

const countFormat = new Intl.NumberFormat("en-US");

export const unsavedLabel = (count: number): string =>
  `${countFormat.format(count)} unsaved ${count === 1 ? "change" : "changes"}`;

const rangeOf = ({ hasMore, offset, rows }: TablePage): string => {
  if (rows.length === 0) {
    return "No rows";
  }
  const range = `Rows ${countFormat.format(offset + 1)}–${countFormat.format(offset + rows.length)}`;
  return hasMore ? `${range}, more below` : range;
};

const READ_ONLY: Record<TableEditing["state"], string> = {
  off: "",
  ready: "",
  unavailable: " · read only",
};

export type DiscardRequest = "leave" | "reload";

interface TableStatusInput {
  state: TablePageState;
  unsaved: number;
  notice: string | null;
  discard: DiscardRequest | null;
}

export const tableStatus = ({
  state,
  unsaved,
  notice,
  discard,
}: TableStatusInput): string => {
  if (discard) {
    const key = discard === "leave" ? "Esc" : keyText("⌘R");
    return `${unsavedLabel(unsaved)}. Press ${key} again to discard.`;
  }
  if (notice) {
    return notice;
  }
  if (unsaved > 0) {
    return unsavedLabel(unsaved);
  }
  return state.page
    ? `${rangeOf(state.page)}${READ_ONLY[state.page.editing.state]}`
    : "";
};
