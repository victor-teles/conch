import type { RowWrite } from "./traits.ts";
import type { BindValue } from "./types.ts";

import { DbError } from "./error.ts";

const NOTHING_SAVED = "Nothing was saved.";

// Both sides come from the same driver and the same SELECT list, so equal
// values always serialise the same way.
export const assertRowUnchanged = (
  rows: readonly unknown[][],
  expected: readonly unknown[]
): void => {
  const [current] = rows;
  if (!current) {
    throw new DbError(
      "ROW_GONE",
      `A row you changed no longer exists. ${NOTHING_SAVED} Reload to see the table as it is now.`
    );
  }
  if (rows.length > 1) {
    throw new DbError(
      "ROW_NOT_UNIQUE",
      `More than one row matches this key. ${NOTHING_SAVED}`
    );
  }
  if (JSON.stringify(current) !== JSON.stringify(expected)) {
    throw new DbError(
      "ROW_CHANGED",
      `Someone else changed a row after you loaded it. ${NOTHING_SAVED} Reload to see the new values.`
    );
  }
};

export const assertOneRowWritten = (affectedRows: number): void => {
  if (affectedRows !== 1) {
    throw new DbError(
      "ROW_NOT_WRITTEN",
      `The database changed ${affectedRows} rows where one was expected. ${NOTHING_SAVED}`
    );
  }
};

export interface RowWriteSession {
  read(sql: string, params: BindValue[]): Promise<unknown[][]>;
  write(sql: string, params: BindValue[]): Promise<number>;
}

// Runs inside the driver's transaction; any throw rolls every row back.
export const applyRowWrites = async (
  writes: readonly RowWrite[],
  session: RowWriteSession,
  signal: AbortSignal
): Promise<{ affectedRows: number }> => {
  for (const { check, params, sql } of writes) {
    if (signal.aborted) {
      throw DbError.cancelled();
    }
    if (check) {
      // oxlint-disable-next-line no-await-in-loop -- one connection runs one statement at a time, in order
      const rows = await session.read(check.sql, check.params);
      assertRowUnchanged(rows, check.expected);
    }
    // oxlint-disable-next-line no-await-in-loop -- same
    assertOneRowWritten(await session.write(sql, params));
  }
  return { affectedRows: writes.length };
};
