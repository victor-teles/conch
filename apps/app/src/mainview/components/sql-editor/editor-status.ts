import { rowsPhrase } from "@conch/rpc";

import type { EditorTransaction } from "@/lib/ipc";

const LEAVE =
  "A transaction is open. Press Esc again to roll it back and leave.";

export const transactionSummary = ({
  changedRows,
  statements,
}: EditorTransaction): string => {
  if (statements === 0) {
    return "Nothing changed yet";
  }
  const count = `${statements} ${statements === 1 ? "statement" : "statements"}`;
  return changedRows === 0
    ? `${count} not saved yet`
    : `${count}, ${rowsPhrase(changedRows)} not saved yet`;
};

interface EditorStatusInput {
  isLeaving: boolean;
  isRunning: boolean;
  notice: string | null;
}

export const editorStatus = ({
  isLeaving,
  isRunning,
  notice,
}: EditorStatusInput): string => {
  if (isLeaving) {
    return LEAVE;
  }
  if (isRunning) {
    return "Running. Press Esc to stop.";
  }
  return notice ?? "";
};
