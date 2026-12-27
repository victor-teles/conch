import { z } from "zod";

export const TABLE_PAGE_ROWS = 100;
export const MAX_ROW_CHANGES = 100;
export const MAX_TABLE_FILTER = 500;
const MAX_CELL_CHARS = 1_000_000;

const Name = z.string().min(1).max(300);

export const TableTarget = z.object({
  connectionId: z.string().min(1).max(200),
  schema: z.string().max(300),
  table: Name,
});
export type TableTarget = z.infer<typeof TableTarget>;

export const OpenTableRequest = TableTarget.extend({
  filter: z.string().max(MAX_TABLE_FILTER),
  offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
});
export type OpenTableRequest = z.infer<typeof OpenTableRequest>;

export interface TableColumn {
  name: string;
  dataType: string;
  isNullable: boolean;
  isKey: boolean;
  isEditable: boolean;
  hasDefault: boolean;
}

export type TableEditing =
  | { state: "ready" }
  | { state: "off" }
  | { state: "unavailable"; reason: string };

export interface TablePage {
  pageId: string;
  columns: TableColumn[];
  rows: unknown[][];
  offset: number;
  hasMore: boolean;
  editing: TableEditing;
}

const RowIndex = z.number().int().min(0).max(TABLE_PAGE_ROWS);
const RowValues = z.record(Name, z.string().max(MAX_CELL_CHARS).nullable());

// Rows are named by their place on a page bun still holds, so a window can
// point at a row but never say what it held.
export const RowChange = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("update"),
    rowIndex: RowIndex,
    values: RowValues,
  }),
  z.object({ kind: z.literal("delete"), rowIndex: RowIndex }),
  z.object({ kind: z.literal("insert"), values: RowValues }),
]);
export type RowChange = z.infer<typeof RowChange>;

const changesEachRowOnce = (changes: readonly RowChange[]): boolean => {
  const rows = changes.flatMap((change) =>
    change.kind === "insert" ? [] : [change.rowIndex]
  );
  return new Set(rows).size === rows.length;
};

export const PrepareRowChangesRequest = z.object({
  changes: z
    .array(RowChange)
    .min(1)
    .max(MAX_ROW_CHANGES)
    .refine(changesEachRowOnce, "Each row can change once per save."),
  pageId: z.string().min(1).max(100),
});
export type PrepareRowChangesRequest = z.infer<typeof PrepareRowChangesRequest>;
