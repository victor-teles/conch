import type { DatabaseConnection, SqlTransaction } from "@conch/core";
import type { EditorTransaction } from "@conch/rpc";

import { rowsPhrase } from "@conch/rpc";

const MAX_STATEMENT_CHARS = 4000;
const MAX_SCRIPT_CHARS = 60_000;

export interface SavedStatement {
  sql: string;
  affectedRows: number | null;
}

export interface EditorSession {
  connection: DatabaseConnection;
  transaction: SqlTransaction;
  startedAt: Date;
  statements: SavedStatement[];
}

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export const changedRowsOf = (statements: readonly SavedStatement[]): number =>
  statements.reduce((sum, { affectedRows }) => sum + (affectedRows ?? 0), 0);

export const transactionOf = ({
  startedAt,
  statements,
}: EditorSession): EditorTransaction => ({
  changedRows: changedRowsOf(statements),
  startedAt: startedAt.toISOString(),
  statements: statements.length,
});

export const statementsPhrase = (count: number): string =>
  `${count} ${count === 1 ? "statement" : "statements"}`;

const scriptLine = ({ affectedRows, sql }: SavedStatement): string =>
  affectedRows === null
    ? `${clip(sql, MAX_STATEMENT_CHARS)};`
    : `${clip(sql, MAX_STATEMENT_CHARS)};\n-- ${rowsPhrase(affectedRows)}`;

// What the confirm sheet and the activity log show. A very long script says
// how much of it is missing.
export const scriptOf = (statements: readonly SavedStatement[]): string => {
  const lines: string[] = [];
  let length = 0;
  for (const [index, statement] of statements.entries()) {
    const line = scriptLine(statement);
    length += line.length;
    if (length > MAX_SCRIPT_CHARS) {
      lines.push(`-- and ${statementsPhrase(statements.length - index)} more`);
      break;
    }
    lines.push(line);
  }
  return lines.join("\n\n");
};
