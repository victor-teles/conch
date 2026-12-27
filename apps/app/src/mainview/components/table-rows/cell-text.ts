import { exactText } from "@conch/rpc";

import type { RowValues } from "./row-edits";

const MAX_SHOWN = 300;

// What a cell holds: its text, null for NULL, undefined for a new row's cell
// that is left to the database.
export type CellText = string | null | undefined;

export const loadedText = (value: unknown): string | null =>
  value === null || value === undefined ? null : exactText(value);

export const cellText = (
  row: readonly unknown[] | null,
  index: number,
  name: string,
  edits: RowValues | null
): CellText => {
  const edited = edits?.[name];
  if (edited !== undefined) {
    return edited;
  }
  return row ? loadedText(row[index]) : undefined;
};

export const shownText = (text: string): string =>
  text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}…` : text;

// A text field turns every line break into \n; this puts back the ones the
// value had.
export const keepLineBreaks = (original: string, edited: string): string =>
  original.includes("\r\n") ? edited.replaceAll(/\r?\n/g, "\r\n") : edited;
