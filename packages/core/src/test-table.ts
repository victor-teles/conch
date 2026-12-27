import type { ColumnDetail, TableItem } from "./types.ts";

export const column = (
  name: string,
  dataType: string,
  overrides: Partial<ColumnDetail> = {}
): ColumnDetail => ({
  dataType,
  defaultValue: null,
  isNullable: true,
  isPrimaryKey: false,
  name,
  ...overrides,
});

export const key = (name: string, dataType: string): ColumnDetail =>
  column(name, dataType, { isNullable: false, isPrimaryKey: true });

export const table = (
  columns: ColumnDetail[],
  overrides: Partial<TableItem> = {}
): TableItem => ({
  columns,
  foreignKeys: [],
  indexes: [],
  name: "orders",
  rowEstimate: null,
  ...overrides,
});
