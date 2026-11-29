import type { AskExample, AskPorts } from "@conch/agent";
import type {
  DatabaseConnection,
  DialectType,
  TabularResult,
} from "@conch/core";
import type { Widget } from "@conch/rpc";

import { effectiveValueHints } from "@conch/core/client";

import type { ValueHintCache } from "./value-hints.ts";

export interface AskContextDeps {
  valueHints?: ValueHintCache;
  listWidgets?: () => Promise<readonly Widget[]>;
}

export interface AskContextTarget {
  connection: DatabaseConnection;
  database: string;
  dialect: DialectType | null;
  run(sql: string, signal: AbortSignal): Promise<TabularResult>;
}

type ContextPorts = Pick<AskPorts, "loadExamples" | "loadValueHints" | "notes">;

export const examplesFor = (
  widgets: readonly Widget[],
  connectionId: string,
  database: string
): AskExample[] =>
  widgets.flatMap(({ name, source }) =>
    source.kind === "sql" &&
    source.connectionId === connectionId &&
    (source.database === null || source.database === database)
      ? [{ sql: source.sqlTemplate, title: name }]
      : []
  );

export const askContextPorts = (
  deps: AskContextDeps,
  { connection, database, dialect, run }: AskContextTarget
): ContextPorts => {
  const ports: ContextPorts = {};
  const notes = connection.aiNotes?.trim();
  if (notes) {
    ports.notes = notes;
  }
  const { listWidgets, valueHints } = deps;
  if (!dialect) {
    return ports;
  }
  if (listWidgets) {
    ports.loadExamples = async () =>
      examplesFor(await listWidgets(), connection.id, database);
  }
  if (valueHints && effectiveValueHints(connection)) {
    const target = { connectionId: connection.id, database, dialect, run };
    ports.loadValueHints = (columns, signal) =>
      valueHints.load(target, columns, signal);
  }
  return ports;
};
