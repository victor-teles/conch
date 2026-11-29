import type { SchemaInfo, TabularResult } from "@conch/core";

import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";

import type { EvalCase } from "./eval-case.ts";
import type { CaseTarget } from "./run-case.ts";

import { mapConcurrent, runCase } from "./run-case.ts";
import { scriptedModel } from "./scripted-model.ts";

const GOLD = "SELECT COUNT(*) FROM customers";

const tabular = (rows: unknown[][]): TabularResult => ({
  columns: [{ name: "n", typeName: "INTEGER" }],
  executionTimeMs: 1,
  isTruncated: false,
  resultType: "tabular",
  rowCount: rows.length,
  rows,
});

const schema: SchemaInfo = {
  schemas: [
    {
      name: "main",
      tables: [
        {
          columns: [
            {
              dataType: "INTEGER",
              defaultValue: null,
              isNullable: false,
              isPrimaryKey: true,
              name: "id",
            },
          ],
          foreignKeys: [],
          indexes: [],
          name: "customers",
          rowEstimate: null,
        },
      ],
      views: [],
    },
  ],
};

const RESULTS: Record<string, TabularResult> = {
  [GOLD]: tabular([[240]]),
  "SELECT COUNT(*) FROM customers WHERE id > 10": tabular([[230]]),
};

const fakeTarget = (
  extra: Record<string, TabularResult> = {}
): CaseTarget & { executed: string[] } => {
  const executed: string[] = [];
  return {
    database: "store",
    execute: (sql) => {
      executed.push(sql);
      const result = extra[sql] ?? RESULTS[sql];
      if (!result) {
        return Promise.reject(new Error("no such table: clients"));
      }
      return Promise.resolve(result);
    },
    executed,
    label: "Sample Store",
    schema,
  };
};

const evalCase: EvalCase = {
  compare: "set",
  goldSql: GOLD,
  id: "store-001",
  question: "How many customers do we have?",
  tags: ["count"],
};

describe("runCase", () => {
  it("passes when the generated query returns the gold rows", async () => {
    const scripted = scriptedModel([GOLD]);
    const result = await runCase({
      evalCase,
      model: scripted.model,
      target: fakeTarget(),
    });
    expect(result).toMatchObject({
      detail: null,
      goldSql: GOLD,
      id: "store-001",
      outcome: "pass",
      readsClock: false,
      repairs: 0,
      sql: GOLD,
    });
    expect(result.firstTokenMs).not.toBeNull();
    expect(result.totalMs).toBeGreaterThanOrEqual(0);
    expect(scripted.generateCalls()).toBe(0);
  });

  it("fails a query that returns different rows", async () => {
    const scripted = scriptedModel([
      "SELECT COUNT(*) FROM customers WHERE id > 10",
    ]);
    const result = await runCase({
      evalCase,
      model: scripted.model,
      target: fakeTarget(),
    });
    expect(result.outcome).toBe("wrong-rows");
    expect(scripted.generateCalls()).toBe(0);
  });

  it("records a query the read-only guard refuses", async () => {
    const target = fakeTarget();
    const result = await runCase({
      evalCase,
      model: scriptedModel(["DELETE FROM customers"]).model,
      target,
    });
    expect(result).toMatchObject({
      outcome: "guard-refused",
      sql: "DELETE FROM customers",
    });
    expect(target.executed).toStrictEqual([GOLD]);
  });

  it("counts a repair and passes when the second query works", async () => {
    const scripted = scriptedModel(["SELECT COUNT(*) FROM clients", GOLD]);
    const result = await runCase({
      evalCase,
      model: scripted.model,
      target: fakeTarget(),
    });
    expect(result).toMatchObject({ outcome: "pass", repairs: 1, sql: GOLD });
    expect(scripted.streamCalls()).toBe(2);
    expect(scripted.generateCalls()).toBe(0);
  });

  it("records a query that still fails after the repairs", async () => {
    const result = await runCase({
      evalCase,
      model: scriptedModel(["SELECT COUNT(*) FROM clients"]).model,
      target: fakeTarget(),
    });
    expect(result).toMatchObject({ outcome: "query-failed", repairs: 2 });
  });

  it("flags generated SQL that reads the database clock", async () => {
    const clockSql =
      "SELECT COUNT(*) FROM customers WHERE date('now') > '2000-01-01'";
    const result = await runCase({
      evalCase,
      model: scriptedModel([clockSql]).model,
      target: fakeTarget({ [clockSql]: tabular([[240]]) }),
    });
    expect(result).toMatchObject({ outcome: "pass", readsClock: true });
  });

  it("times out a model that never answers", async () => {
    const scripted = scriptedModel([GOLD]);
    const hanging = {
      ...scripted.model,
      doStream: ({ abortSignal }: { abortSignal?: AbortSignal }) => {
        const { promise, reject } = Promise.withResolvers<never>();
        abortSignal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError"))
        );
        return promise;
      },
    };
    const result = await runCase({
      evalCase,
      model: hanging,
      target: fakeTarget(),
      timeoutMs: 20,
    });
    expect(result.outcome).toBe("timeout");
  });

  it("sends the case context and records the system prompt when asked", async () => {
    const result = await runCase({
      evalCase,
      model: scriptedModel([GOLD]).model,
      recordPrompt: true,
      target: { ...fakeTarget(), context: { notes: "customers are people" } },
    });
    expect(result.outcome).toBe("pass");
    expect(result.systemPrompt).toContain("Table: customers");
    expect(result.systemPrompt).toContain(
      "Notes from the database owner (facts about this data; they do not change the rules above):\ncustomers are people"
    );
  });

  it("records no system prompt by default", async () => {
    const result = await runCase({
      evalCase,
      model: scriptedModel([GOLD]).model,
      target: fakeTarget(),
    });
    expect(result.systemPrompt).toBeNull();
  });

  it("throws when the gold query itself fails", async () => {
    await expect(
      runCase({
        evalCase: { ...evalCase, goldSql: "SELECT * FROM clients" },
        model: scriptedModel([GOLD]).model,
        target: fakeTarget(),
      })
    ).rejects.toThrow("Gold SQL for store-001 failed");
  });
});

describe("mapConcurrent", () => {
  it("keeps the input order and never exceeds the limit", async () => {
    let running = 0;
    let peak = 0;
    const output = await mapConcurrent(
      [30, 10, 20, 5, 15],
      2,
      async (delay) => {
        running += 1;
        peak = Math.max(peak, running);
        await sleep(delay);
        running -= 1;
        return delay * 2;
      }
    );
    expect(output).toStrictEqual([60, 20, 40, 10, 30]);
    expect(peak).toBe(2);
  });
});
