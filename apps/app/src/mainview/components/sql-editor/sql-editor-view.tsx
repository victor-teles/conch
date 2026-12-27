import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { FooterHint } from "@/components/launcher/launcher-footer";
import type { DatabaseConnection } from "@/lib/connections";

import { ActionSheetLayer } from "@/components/actions/action-sheet-layer";
import { ActionsMenu } from "@/components/launcher/actions/actions-menu";
import { SECOND_KEYS } from "@/components/launcher/actions/menu-action";
import { LauncherFooter } from "@/components/launcher/launcher-footer";
import { useLeaveGuard } from "@/components/launcher/leave-guard";
import { useTableCatalog } from "@/components/launcher/schema/use-table-catalog";
import { useFlashMessage } from "@/hooks/use-flash-message";
import { sqlDialectOf } from "@/lib/connections";
import { cn } from "@/lib/utils";

import { editorActions } from "./editor-actions";
import { readDraft, withOpenedSql, writeDraft } from "./editor-draft";
import { EditorHeader } from "./editor-header";
import { EditorResults } from "./editor-results";
import { editorStatus } from "./editor-status";
import { TransactionBar } from "./transaction-bar";
import { useCodeEditor } from "./use-code-editor";
import { useEditorCommands } from "./use-editor-commands";
import { useEditorMenu } from "./use-editor-menu";
import { useEditorRuns } from "./use-editor-runs";
import { useEditorTransaction } from "./use-editor-transaction";

const HEADER_ID = "sql-editor-header";
const NOTICE_MS = 3200;
const FRAME = { height: "var(--panel-max-height)" } as const;
const RUN_ALL_HINT: FooterHint = { keys: ["⇧", "⌘", "↩"], label: "Run all" };
const ACTIONS_HINT: FooterHint = { keys: ["⌘", "K"], label: "Actions" };
const HINTS = [RUN_ALL_HINT, ACTIONS_HINT] as const;
const STOP_KEYS = ["⌘", "."] as const;

interface SqlEditorViewProps {
  connection: DatabaseConnection;
  // SQL to add to what the connection's editor already holds.
  sql: string;
  onBack: () => void;
}

export function SqlEditorView({ connection, sql, onBack }: SqlEditorViewProps) {
  const connectionId = connection.id;
  const dialect = sqlDialectOf(connection.type) ?? "postgresql";
  const [initial] = useState(() => withOpenedSql(readDraft(connectionId), sql));
  useEffect(
    () => writeDraft(connectionId, initial.text),
    [connectionId, initial]
  );
  const hostRef = useRef<HTMLDivElement>(null);
  const { catalog } = useTableCatalog(connection);
  const { flash: announce, message: notice } = useFlashMessage(NOTICE_MS);
  const editor = useCodeEditor({
    dialect,
    hostRef,
    initial,
    onChange: (text) => writeDraft(connectionId, text),
    schema: catalog.status === "ready" ? catalog.peek.schema : null,
  });
  const { focus } = editor;
  const menu = useEditorMenu(focus);
  const { close: handleCloseMenu } = menu;
  const runs = useEditorRuns(connectionId, announce);
  const { actionRun, isRunning, show: handleShow } = runs;
  const transaction = useEditorTransaction(connectionId, runs.report);
  const commands = useEditorCommands({
    announce,
    connectionId,
    dialect,
    editor,
    isReviewing: actionRun.state.phase !== "idle",
    menu,
    onBack,
    runs,
    transaction,
  });
  const {
    commit: handleCommit,
    isLeaving,
    leave: handleBack,
    rollBack: handleRollBack,
    runAction: handleAction,
  } = commands;
  useLeaveGuard(isRunning || transaction !== null, handleBack);

  const hasResults = runs.runs.length > 0;

  return (
    <div
      aria-label="SQL Editor"
      className="flex min-h-0 flex-col outline-none"
      data-slot="sql-editor"
      onKeyDownCapture={commands.handleKeyDownCapture}
      role="group"
      style={FRAME}
    >
      <EditorHeader
        connection={connection}
        id={HEADER_ID}
        onBack={handleBack}
      />
      {transaction ? (
        <TransactionBar
          disabled={isRunning}
          onCommit={handleCommit}
          onRollBack={handleRollBack}
          transaction={transaction}
        />
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          className={cn("min-h-0 flex-1", !hasResults && "launcher-body")}
          ref={hostRef}
        />
        {hasResults ? (
          <EditorResults
            onShow={handleShow}
            runs={runs.runs}
            shownId={runs.shownId}
          />
        ) : null}
        <AnimatePresence>
          {menu.isOpen ? (
            <ActionsMenu
              actions={editorActions({
                hasTransaction: transaction !== null,
                isRunning,
              })}
              anchorId={HEADER_ID}
              armedId={null}
              onClose={handleCloseMenu}
              onRun={handleAction}
              title="SQL Editor"
            />
          ) : null}
        </AnimatePresence>
        <ActionSheetLayer onClosed={focus} run={actionRun} />
      </div>
      <LauncherFooter
        actionKeys={isRunning ? STOP_KEYS : SECOND_KEYS}
        actionLabel={isRunning ? "Stop" : "Run"}
        hints={HINTS}
        status={
          <span aria-live="polite" className="truncate">
            {editorStatus({ isLeaving, isRunning, notice })}
          </span>
        }
      />
    </div>
  );
}
