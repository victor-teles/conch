interface CatalogRow {
  table_schema: string;
}

export const schemaNames = (
  current: string,
  relations: readonly CatalogRow[]
): string[] => [
  ...new Set([current, ...relations.map((row) => row.table_schema)]),
];

export const rowsBySchema = <T extends CatalogRow>(
  rows: readonly T[]
): ((schema: string) => T[]) => {
  const grouped = Map.groupBy(rows, (row) => row.table_schema);
  return (schema) => grouped.get(schema) ?? [];
};
