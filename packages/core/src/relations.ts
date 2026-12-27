import type { SchemaInfo, TableItem, ViewItem } from "./types.ts";

export interface Relation {
  type: "table" | "view";
  schema: string;
  table: TableItem;
}

const viewAsTable = (view: ViewItem): TableItem => ({
  ...view,
  foreignKeys: [],
  indexes: [],
  rowEstimate: null,
});

export const relationsOf = (info: SchemaInfo): Relation[] =>
  info.schemas.flatMap(({ name: schema, tables, views }) => [
    ...tables.map((table): Relation => ({ schema, table, type: "table" })),
    ...views.map(
      (view): Relation => ({ schema, table: viewAsTable(view), type: "view" })
    ),
  ]);
