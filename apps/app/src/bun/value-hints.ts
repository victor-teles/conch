import type { ColumnRef, ValueHints } from "@conch/agent";
import type { DialectType, TabularResult } from "@conch/core";

import { valueHintKey } from "@conch/agent";
import { qualifiedTable, quoteIdentifier } from "@conch/core/client";

export const VALUE_SAMPLE_ROWS = 5000;
export const MAX_CATEGORY_VALUES = 20;
export const MAX_CATEGORY_VALUE_LENGTH = 40;
export const VALUE_HINT_TTL_MS = 60 * 60 * 1000;
export const VALUE_HINT_CONCURRENCY = 4;

export interface ValueHintTarget {
  connectionId: string;
  database: string;
  dialect: DialectType;
  run(sql: string, signal: AbortSignal): Promise<TabularResult>;
}

export interface ValueHintCache {
  load(
    target: ValueHintTarget,
    columns: readonly ColumnRef[],
    signal: AbortSignal
  ): Promise<ValueHints>;
  invalidate(connectionId: string): void;
}

export const valueSampleSql = (
  dialect: DialectType,
  { schema, table, column }: ColumnRef
): string => {
  const name = quoteIdentifier(dialect, column);
  const from = `${qualifiedTable(dialect, schema, table)} WHERE ${name} IS NOT NULL`;
  const keep = MAX_CATEGORY_VALUES + 1;
  switch (dialect) {
    case "tsql": {
      return `SELECT DISTINCT TOP (${keep}) ${name} FROM (SELECT TOP (${VALUE_SAMPLE_ROWS}) ${name} FROM ${from}) AS s`;
    }
    case "oracle": {
      return `SELECT DISTINCT ${name} FROM (SELECT ${name} FROM ${from} FETCH FIRST ${VALUE_SAMPLE_ROWS} ROWS ONLY) s FETCH FIRST ${keep} ROWS ONLY`;
    }
    default: {
      return `SELECT DISTINCT ${name} FROM (SELECT ${name} FROM ${from} LIMIT ${VALUE_SAMPLE_ROWS}) AS s LIMIT ${keep}`;
    }
  }
};

const textOf = (value: unknown): string | null => {
  if (typeof value === "string") {
    return value;
  }
  if (
    typeof value === "number" ||
    typeof value === "bigint" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }
  return null;
};

export const categoryValues = (result: TabularResult): string[] => {
  const cells = result.rows.map((row) => textOf(row[0]));
  const values = cells.filter((value): value is string => value !== null);
  const isCategory =
    values.length === cells.length &&
    values.length <= MAX_CATEGORY_VALUES &&
    values.every((value) => value.length <= MAX_CATEGORY_VALUE_LENGTH);
  if (!isCategory) {
    return [];
  }
  return [...new Set(values)].toSorted((a, b) =>
    a.localeCompare(b, "en", { numeric: true })
  );
};

const mapLimited = async <T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>
): Promise<R[]> => {
  const results: R[] = [];
  const queue = items.entries();
  const worker = async (): Promise<void> => {
    for (const [index, item] of queue) {
      results[index] = await work(item);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
};

interface Entry {
  values: readonly string[];
  expiresAt: number;
}

export const createValueHintCache = (
  now: () => number = Date.now
): ValueHintCache => {
  const entries = new Map<string, Entry>();
  const inflight = new Map<string, Promise<readonly string[]>>();

  const sample = async (
    target: ValueHintTarget,
    column: ColumnRef,
    key: string,
    signal: AbortSignal
  ): Promise<readonly string[]> => {
    try {
      const values = categoryValues(
        await target.run(valueSampleSql(target.dialect, column), signal)
      );
      entries.set(key, { expiresAt: now() + VALUE_HINT_TTL_MS, values });
      return values;
    } catch {
      if (!signal.aborted) {
        entries.set(key, { expiresAt: now() + VALUE_HINT_TTL_MS, values: [] });
      }
      return [];
    } finally {
      inflight.delete(key);
    }
  };

  const valuesOf = (
    target: ValueHintTarget,
    column: ColumnRef,
    signal: AbortSignal
  ): Promise<readonly string[]> | readonly string[] => {
    const key = `${target.connectionId}::${target.database}::${valueHintKey(column)}`;
    const hit = entries.get(key);
    if (hit && hit.expiresAt > now()) {
      return hit.values;
    }
    const running = inflight.get(key);
    if (running) {
      return running;
    }
    const started = sample(target, column, key, signal);
    inflight.set(key, started);
    return started;
  };

  return {
    invalidate(connectionId) {
      const prefix = `${connectionId}::`;
      for (const key of entries.keys()) {
        if (key.startsWith(prefix)) {
          entries.delete(key);
        }
      }
    },
    async load(target, columns, signal) {
      const lists = await mapLimited(
        columns,
        VALUE_HINT_CONCURRENCY,
        async (column) => await valuesOf(target, column, signal)
      );
      const hints = new Map<string, readonly string[]>();
      for (const [index, column] of columns.entries()) {
        const values = lists[index] ?? [];
        if (values.length > 0) {
          hints.set(valueHintKey(column), values);
        }
      }
      return hints;
    },
  };
};
