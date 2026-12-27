import type { TabularResult } from "@conch/core/client";

import { rowsPhrase } from "@conch/rpc";

import type { EditorOutcome } from "@/lib/ipc";

export type RunOutcome =
  | { kind: "running" }
  | { kind: "rows"; result: TabularResult }
  | { kind: "done"; summary: string }
  | { kind: "failed"; message: string };

export interface StatementRun {
  id: string;
  sql: string;
  outcome: RunOutcome;
}

export interface RunsState {
  runs: StatementRun[];
  shownId: string | null;
}

export type RunsAction =
  | { type: "clear" }
  | { type: "begin"; id: string; sql: string }
  | { type: "settle"; id: string; outcome: RunOutcome }
  | { type: "drop"; id: string }
  | { type: "add"; run: StatementRun }
  | { type: "show"; id: string };

export const NO_RUNS: RunsState = { runs: [], shownId: null };

const isWorthShowing = ({ kind }: RunOutcome): boolean =>
  kind === "rows" || kind === "failed";

// Rows and errors come to the front as they arrive; a plain "12 rows changed"
// never takes the place of rows the script just returned.
const shownAfter = (
  { runs, shownId }: RunsState,
  id: string,
  outcome: RunOutcome
): string | null => {
  const shown = runs.find((run) => run.id === shownId);
  return isWorthShowing(outcome) || !shown || !isWorthShowing(shown.outcome)
    ? id
    : shownId;
};

export const runsReducer = (
  state: RunsState,
  action: RunsAction
): RunsState => {
  switch (action.type) {
    case "clear": {
      return NO_RUNS;
    }
    case "begin": {
      const { id, sql } = action;
      const runs = [
        ...state.runs,
        { id, outcome: { kind: "running" as const }, sql },
      ];
      return { runs, shownId: state.shownId ?? id };
    }
    case "settle": {
      const { id, outcome } = action;
      return {
        runs: state.runs.map((run) =>
          run.id === id ? { ...run, outcome } : run
        ),
        shownId: shownAfter(state, id, outcome),
      };
    }
    case "drop": {
      const runs = state.runs.filter((run) => run.id !== action.id);
      return {
        runs,
        shownId:
          state.shownId === action.id
            ? (runs.at(-1)?.id ?? null)
            : state.shownId,
      };
    }
    case "add": {
      return {
        runs: [...state.runs, action.run],
        shownId: shownAfter(state, action.run.id, action.run.outcome),
      };
    }
    case "show": {
      return { ...state, shownId: action.id };
    }
    default: {
      return state;
    }
  }
};

type FinishedOutcome = Exclude<
  EditorOutcome,
  { kind: "needs-commit" | "needs-confirmation" }
>;

export const runOutcomeOf = (outcome: FinishedOutcome): RunOutcome => {
  switch (outcome.kind) {
    case "rows": {
      return { kind: "rows", result: outcome.result };
    }
    case "changed": {
      const { affectedRows } = outcome;
      return {
        kind: "done",
        summary:
          affectedRows === null
            ? "Done"
            : `${rowsPhrase(affectedRows)} changed`,
      };
    }
    case "began": {
      return { kind: "done", summary: "Transaction open" };
    }
    default: {
      return { kind: "done", summary: "Transaction closed" };
    }
  }
};

const verbOf = (sql: string): string =>
  /[A-Za-z]+/.exec(sql.replaceAll(/--[^\n]*|\/\*[\s\S]*?\*\//g, " "))?.[0] ??
  "SQL";

const countFormat = new Intl.NumberFormat("en-US");

const noteOf = (outcome: RunOutcome): string => {
  switch (outcome.kind) {
    case "rows": {
      const { isTruncated, rowCount } = outcome.result;
      return `${countFormat.format(rowCount)}${isTruncated ? "+" : ""}`;
    }
    case "failed": {
      return "failed";
    }
    case "done": {
      return outcome.summary;
    }
    default: {
      return "…";
    }
  }
};

export const runLabel = ({ outcome, sql }: StatementRun): string =>
  `${verbOf(sql).toUpperCase()} · ${noteOf(outcome)}`;
