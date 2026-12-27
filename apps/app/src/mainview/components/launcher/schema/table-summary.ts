import type { TableItem } from "@conch/core/client";

import type { CatalogTable } from "./table-search";

const compact = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
  notation: "compact",
});
const compactLong = new Intl.NumberFormat("en-US", {
  compactDisplay: "long",
  maximumFractionDigits: 1,
  notation: "compact",
});

export const rowEstimateLabel = (rowEstimate: number | null): string =>
  rowEstimate === null
    ? "rows unknown"
    : `~${compact.format(rowEstimate)} rows`;

export const sizeLabel = ({ table, type }: CatalogTable): string =>
  type === "view" ? "view" : rowEstimateLabel(table.rowEstimate);

const spokenSize = ({ table, type }: CatalogTable): string => {
  if (type === "view") {
    return "view";
  }
  return table.rowEstimate === null
    ? "row count unknown"
    : `about ${compactLong.format(table.rowEstimate)} rows`;
};

const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export const columnCountLabel = (table: TableItem): string =>
  plural(table.columns.length, "column");

export const foreignTargets = (table: TableItem): Map<string, string> => {
  const targets = new Map<string, string>();
  for (const key of table.foreignKeys) {
    for (const [index, column] of key.columns.entries()) {
      const referenced = key.referencedColumns[index];
      if (referenced) {
        targets.set(column, `${key.referencedTable}.${referenced}`);
      }
    }
  }
  return targets;
};

export const tableSummary = (entry: CatalogTable): string => {
  const { table } = entry;
  const parts = [table.name, columnCountLabel(table), spokenSize(entry)];
  const keys = table.columns
    .filter((column) => column.isPrimaryKey)
    .map((column) => column.name);
  if (keys.length > 0) {
    parts.push(`primary key ${keys.join(", ")}`);
  }
  return parts.join(", ");
};
