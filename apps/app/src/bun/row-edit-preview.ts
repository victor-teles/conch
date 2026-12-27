import type { RowWrite } from "@conch/core";
import type { TableRef } from "@conch/core/table-rows";
import type { BoundValue, CompiledAction, RowChange } from "@conch/rpc";

import {
  deleteRowSql,
  insertRowSql,
  rowKeyOf,
  updateRowSql,
} from "@conch/core/table-rows";
import { exactText, rowsPhrase } from "@conch/rpc";

const MAX_OLD_VALUE = 60;

export interface LoadedRows {
  ref: TableRef;
  rows: readonly unknown[][];
}

export interface PlannedChange {
  write: RowWrite;
  bound: BoundValue[];
}

const clip = (text: string): string =>
  text.length > MAX_OLD_VALUE ? `${text.slice(0, MAX_OLD_VALUE - 1)}…` : text;

const cellIn = (
  { table }: TableRef,
  row: readonly unknown[],
  name: string
): unknown => row[table.columns.findIndex((column) => column.name === name)];

const oldValue = (value: unknown): string =>
  value === null || value === undefined ? "NULL" : clip(exactText(value));

const rowName = (ref: TableRef, row: readonly unknown[]): string =>
  (rowKeyOf(ref.dialect, ref.table) ?? [])
    .map(({ name }) => `${name} ${clip(exactText(cellIn(ref, row, name)))}`)
    .join(", ");

// Deletes go first and new rows last, so a key freed by one can be used by
// another in the same save.
const ORDER: Record<RowChange["kind"], number> = {
  delete: 0,
  insert: 2,
  update: 1,
};

const planChange = (
  { ref, rows }: LoadedRows,
  change: RowChange,
  newRow: string
): PlannedChange => {
  if (change.kind === "insert") {
    return {
      bound: Object.entries(change.values).map(([name, value]) => ({
        detail: newRow,
        from: "input",
        name,
        value,
      })),
      write: insertRowSql(ref, change.values),
    };
  }
  const row = rows[change.rowIndex] ?? [];
  if (change.kind === "delete") {
    return {
      bound: [
        {
          detail: "deleted",
          from: "row",
          name: "row",
          value: rowName(ref, row),
        },
      ],
      write: deleteRowSql(ref, row),
    };
  }
  return {
    bound: Object.entries(change.values).map(([name, value]) => ({
      detail: `${rowName(ref, row)} · was ${oldValue(cellIn(ref, row, name))}`,
      from: "input",
      name,
      value,
    })),
    write: updateRowSql(ref, row, change.values),
  };
};

export const planChanges = (
  page: LoadedRows,
  changes: readonly RowChange[]
): PlannedChange[] => {
  const ordered = changes.toSorted((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const firstNew = ordered.findIndex(({ kind }) => kind === "insert");
  const several = firstNew !== -1 && firstNew < ordered.length - 1;
  return ordered.map((change, index) =>
    planChange(
      page,
      change,
      several ? `new row ${index - firstNew + 1}` : "new row"
    )
  );
};

// Every statement once, with how many rows it runs for.
export const compiledChanges = (
  writes: readonly RowWrite[]
): CompiledAction => {
  const counts = new Map<string, number>();
  for (const { sql } of writes) {
    counts.set(sql, (counts.get(sql) ?? 0) + 1);
  }
  return {
    kind: "sql",
    params: writes.flatMap(({ params }) => params),
    statement: [...counts]
      .map(([sql, count]) =>
        count > 1 ? `${sql}; -- ${rowsPhrase(count)}` : `${sql};`
      )
      .join("\n"),
  };
};

export const saveLabel = (count: number, table: string): string =>
  `Save ${count} ${count === 1 ? "change" : "changes"} to ${table}`;
