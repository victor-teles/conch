import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import type { EditorOutcome } from "@/lib/ipc";

import { useActionRun } from "@/components/actions/use-action-run";
import { failureOf } from "@/components/widgets/use-widget-run";
import {
  cancelEditorRun,
  prepareEditorCommit,
  prepareEditorStatement,
  runEditorStatement,
  setWriteActionsAllowed,
} from "@/lib/ipc";

import type { RunOutcome } from "./statement-runs";

import { NO_RUNS, runOutcomeOf, runsReducer } from "./statement-runs";

// A longer script would push everything else out of History.
export const MAX_REMEMBERED_SCRIPT = 10;

interface Script {
  statements: readonly string[];
  remember: boolean;
}

interface Waiting extends Script {
  // The statement the confirm sheet is about.
  sql: string;
}

const failed = (error: unknown): RunOutcome => ({
  kind: "failed",
  message: failureOf(error).message,
});

const stopOnBun = async (runId: string): Promise<void> => {
  try {
    await cancelEditorRun(runId);
  } catch (error) {
    console.error("[editor] cancel failed", error);
  }
};

// Runs statements in order and stops at the first that fails or needs a
// confirmation. Confirming picks up where the script stopped.
export const useEditorRuns = (
  connectionId: string,
  announce: (text: string) => void
) => {
  const [state, dispatch] = useReducer(runsReducer, NO_RUNS);
  const [isRunning, setIsRunning] = useState(false);
  const activeId = useRef<string | null>(null);
  const waiting = useRef<Waiting | null>(null);
  const actionRun = useActionRun(announce);
  const { close, confirm, run: review } = actionRun;

  const cancel = useCallback(() => {
    const runId = activeId.current;
    if (runId) {
      activeId.current = null;
      stopOnBun(runId);
    }
  }, []);
  useEffect(() => cancel, [cancel]);

  // The first change on a connection asks to turn changes on.
  const runAllowed = async (
    sql: string,
    runId: string,
    remember: boolean
  ): Promise<EditorOutcome> => {
    const request = { connectionId, remember, runId, sql };
    try {
      return await runEditorStatement(request);
    } catch (error) {
      if (failureOf(error).code !== "WRITES_NOT_ALLOWED") {
        throw error;
      }
      const { allowed } = await setWriteActionsAllowed(
        "connection",
        connectionId,
        true
      );
      if (!allowed) {
        throw error;
      }
      return await runEditorStatement(request);
    }
  };

  const askFirst = (outcome: EditorOutcome, held: Waiting) => {
    waiting.current = held;
    if (outcome.kind === "needs-commit") {
      review("Commit", () => prepareEditorCommit(connectionId));
    } else {
      review("Run", () => prepareEditorStatement(connectionId, held.sql));
    }
  };

  // Resolves to false when the script has to stop here.
  const runOne = async (
    sql: string,
    runId: string,
    rest: Script
  ): Promise<boolean> => {
    const id = crypto.randomUUID();
    dispatch({ id, sql, type: "begin" });
    try {
      const outcome = await runAllowed(sql, runId, rest.remember);
      if (
        outcome.kind === "needs-commit" ||
        outcome.kind === "needs-confirmation"
      ) {
        dispatch({ id, type: "drop" });
        askFirst(outcome, { ...rest, sql });
        return false;
      }
      dispatch({ id, outcome: runOutcomeOf(outcome), type: "settle" });
      return true;
    } catch (error) {
      dispatch({ id, outcome: failed(error), type: "settle" });
      return false;
    }
  };

  const runScript = async ({ remember, statements }: Script) => {
    const runId = crypto.randomUUID();
    activeId.current = runId;
    setIsRunning(true);
    for (const [index, sql] of statements.entries()) {
      const rest = { remember, statements: statements.slice(index + 1) };
      if (!(await runOne(sql, runId, rest)) || activeId.current !== runId) {
        break;
      }
    }
    if (activeId.current === runId) {
      activeId.current = null;
    }
    setIsRunning(false);
  };

  const run = (
    statements: readonly string[],
    { keepResults = false }: { keepResults?: boolean } = {}
  ) => {
    if (isRunning) {
      announce("A statement is still running.");
      return;
    }
    if (statements.length === 0) {
      announce("There is no statement to run.");
      return;
    }
    if (!keepResults) {
      dispatch({ type: "clear" });
    }
    runScript({
      remember: statements.length <= MAX_REMEMBERED_SCRIPT,
      statements,
    });
  };

  const handleClose = useCallback(() => {
    waiting.current = null;
    close();
  }, [close]);

  // A confirmation that worked needs no second look.
  const handleConfirm = async () => {
    const held = waiting.current;
    const outcome = await confirm();
    if (outcome?.ok && held) {
      handleClose();
      dispatch({
        run: {
          id: crypto.randomUUID(),
          outcome: { kind: "done", summary: outcome.summary },
          sql: held.sql,
        },
        type: "add",
      });
      if (held.statements.length > 0) {
        runScript(held);
      }
    }
    return outcome;
  };

  const report = useCallback(
    (message: string) =>
      dispatch({
        run: {
          id: crypto.randomUUID(),
          outcome: { kind: "failed", message },
          sql: "ROLLBACK",
        },
        type: "add",
      }),
    []
  );
  const show = useCallback((id: string) => dispatch({ id, type: "show" }), []);

  return {
    ...state,
    actionRun: { ...actionRun, close: handleClose, confirm: handleConfirm },
    cancel,
    isRunning,
    report,
    run,
    show,
  };
};

export type EditorRuns = ReturnType<typeof useEditorRuns>;
