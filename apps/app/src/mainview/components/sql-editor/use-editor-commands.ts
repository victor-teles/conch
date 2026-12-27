import type { DialectType } from "@conch/core/client";
import type { KeyboardEvent } from "react";

import { splitSqlStatements } from "@conch/core/client";

import type { EditorTransaction } from "@/lib/ipc";

import { useArmedConfirm } from "@/hooks/use-armed-confirm";
import { copyText } from "@/lib/clipboard";
import { getErrorMessage } from "@/lib/error-message";
import { formatSql, runEditorStatement } from "@/lib/ipc";

import type { EditorAction, EditorActionId } from "./editor-actions";
import type { CodeEditor } from "./use-code-editor";
import type { EditorMenu } from "./use-editor-menu";
import type { EditorRuns } from "./use-editor-runs";

import { statementsToRun } from "./current-statement";
import { editorKey } from "./editor-actions";

const rollBackQuietly = async (connectionId: string): Promise<void> => {
  try {
    await runEditorStatement({
      connectionId,
      remember: false,
      runId: crypto.randomUUID(),
      sql: "ROLLBACK",
    });
  } catch (error) {
    console.error("[editor] could not roll back", error);
  }
};

interface UseEditorCommandsOptions {
  connectionId: string;
  dialect: DialectType;
  editor: CodeEditor;
  runs: EditorRuns;
  transaction: EditorTransaction | null;
  menu: EditorMenu;
  // The confirm sheet has the keys.
  isReviewing: boolean;
  announce: (text: string) => void;
  onBack: () => void;
}

// Keys, the menu and the buttons all run the same commands.
export const useEditorCommands = ({
  connectionId,
  dialect,
  editor,
  runs,
  transaction,
  menu,
  isReviewing,
  announce,
  onBack,
}: UseEditorCommandsOptions) => {
  const { arm, armed, disarm } = useArmedConfirm();
  const isLeaving = armed && transaction !== null;

  const runControl = (sql: string, idle: string) => {
    if (transaction) {
      runs.run([sql], { keepResults: true });
    } else {
      announce(idle);
    }
  };

  const format = async () => {
    try {
      editor.replace(await formatSql(editor.read().text, dialect));
    } catch (error) {
      announce(getErrorMessage(error, "The SQL couldn't be formatted."));
    }
  };

  const copy = async () => {
    announce(
      (await copyText(editor.read().text)) ? "Copied the SQL" : "Couldn't copy"
    );
  };

  const perform = (id: EditorActionId) => {
    editor.dropCompletion();
    const commands: Record<EditorActionId, () => void> = {
      commit: () => runControl("COMMIT", "There is nothing to commit."),
      copy,
      format,
      "roll-back": () => runControl("ROLLBACK", "No transaction is open."),
      run: () =>
        runs.run(
          statementsToRun(editor.read(), dialect).map(({ text }) => text)
        ),
      "run-all": () =>
        runs.run(
          splitSqlStatements(editor.read().text, dialect).map(
            ({ text }) => text
          )
        ),
      stop: runs.cancel,
    };
    commands[id]();
  };

  // First stops what runs, then asks before it drops an open transaction.
  const leave = () => {
    if (runs.isRunning) {
      runs.cancel();
      return;
    }
    if (transaction && !isLeaving) {
      arm();
      return;
    }
    disarm();
    if (transaction) {
      rollBackQuietly(connectionId);
    }
    onBack();
  };

  // Runs before the editor, which has its own meaning for ⌘↵.
  const handleKeyDownCapture = (event: KeyboardEvent<HTMLElement>) => {
    const key = menu.isOpen || isReviewing ? null : editorKey(event);
    if (!key) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (key.kind === "menu") {
      menu.open();
    } else if (key.kind === "action") {
      perform(key.id);
    } else {
      const run = runs.runs[key.index];
      if (run) {
        runs.show(run.id);
      }
    }
  };

  return {
    commit: () => perform("commit"),
    handleKeyDownCapture,
    isLeaving,
    leave,
    rollBack: () => perform("roll-back"),
    runAction: ({ id }: EditorAction) => {
      menu.close();
      perform(id);
    },
  };
};
