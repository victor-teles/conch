import type { TabularResult } from "@conch/core/client";

import { describe, expect, it } from "vitest";

import type { RunOutcome, RunsAction, RunsState } from "./statement-runs";

import { NO_RUNS, runLabel, runOutcomeOf, runsReducer } from "./statement-runs";

const result: TabularResult = {
  columns: [{ name: "n", typeName: "int4" }],
  executionTimeMs: 1,
  isTruncated: false,
  resultType: "tabular",
  rowCount: 1200,
  rows: [],
};
const ROWS: RunOutcome = { kind: "rows", result };
const DONE: RunOutcome = { kind: "done", summary: "1 row changed" };
const FAILED: RunOutcome = { kind: "failed", message: "no" };

const play = (...actions: RunsAction[]): RunsState => {
  let state = NO_RUNS;
  for (const action of actions) {
    state = runsReducer(state, action);
  }
  return state;
};

const ran = (id: string, outcome: RunOutcome): RunsAction[] => [
  { id, sql: "SELECT 1", type: "begin" },
  { id, outcome, type: "settle" },
];

describe("runs", () => {
  it("shows the first run while it is running", () => {
    expect(play({ id: "a", sql: "SELECT 1", type: "begin" })).toMatchObject({
      runs: [{ outcome: { kind: "running" } }],
      shownId: "a",
    });
  });

  it("brings the latest rows or error to the front", () => {
    expect(play(...ran("a", ROWS), ...ran("b", ROWS)).shownId).toBe("b");
    expect(play(...ran("a", ROWS), ...ran("b", FAILED)).shownId).toBe("b");
  });

  it("keeps rows on screen when a later statement only changed something", () => {
    expect(play(...ran("a", ROWS), ...ran("b", DONE)).shownId).toBe("a");
    expect(play(...ran("a", DONE), ...ran("b", DONE)).shownId).toBe("b");
  });

  it("shows what is left after a run is dropped", () => {
    const state = play(
      ...ran("a", DONE),
      { id: "b", sql: "COMMIT", type: "begin" },
      { id: "b", type: "show" },
      { id: "b", type: "drop" }
    );
    expect(state).toMatchObject({ runs: [{ id: "a" }], shownId: "a" });
  });

  it("adds a finished run and clears", () => {
    const run = { id: "c", outcome: FAILED, sql: "ROLLBACK" };
    expect(play({ run, type: "add" })).toStrictEqual({
      runs: [run],
      shownId: "c",
    });
    expect(play({ run, type: "add" }, { type: "clear" })).toBe(NO_RUNS);
  });
});

describe("run outcomes", () => {
  it.each([
    [
      { affectedRows: 3, executionTimeMs: 1, kind: "changed" },
      "3 rows changed",
    ],
    [{ affectedRows: null, executionTimeMs: 1, kind: "changed" }, "Done"],
    [{ kind: "began" }, "Transaction open"],
    [{ kind: "ended" }, "Transaction closed"],
  ] as const)("describes %o", (outcome, summary) => {
    expect(runOutcomeOf(outcome)).toStrictEqual({ kind: "done", summary });
  });

  it("keeps the rows", () => {
    expect(runOutcomeOf({ kind: "rows", result })).toStrictEqual(ROWS);
  });
});

describe("run label", () => {
  it.each([
    ["-- totals\nselect 1", ROWS, "SELECT · 1,200"],
    [
      "select 1",
      { kind: "rows", result: { ...result, isTruncated: true } },
      "SELECT · 1,200+",
    ],
    ["update t", DONE, "UPDATE · 1 row changed"],
    ["delete from t", FAILED, "DELETE · failed"],
    ["select 1", { kind: "running" }, "SELECT · …"],
  ] as [string, RunOutcome, string][])("labels %j", (sql, outcome, label) => {
    expect(runLabel({ id: "a", outcome, sql })).toBe(label);
  });
});
