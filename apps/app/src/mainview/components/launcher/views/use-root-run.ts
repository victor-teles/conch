import type { DialectType } from "@conch/core/client";

import { previewSql } from "@conch/core/client";
import { useCallback } from "react";

import type { RootAlert } from "@/components/watches/use-alerts";
import type { DatabaseConnection } from "@/lib/connections";
import type { LookupValue, ParamValues, TableTarget } from "@/lib/ipc";

import type { RootItem } from "./root-items";
import type { RootAskActions } from "./root-view";

import { isShownAnswer } from "./root-items";

export interface PreviewTarget {
  connectionId: string;
  dialect: DialectType;
}

interface UseRootRunOptions {
  items: readonly RootItem[];
  ask: RootAskActions;
  startLookup: (value: LookupValue, connectionId: string) => void;
  preview: PreviewTarget | null;
  runWidget: (widgetId: string, values: ParamValues) => void;
  openBoard: (boardId: string) => void;
  openTable: (target: TableTarget) => void;
  openApp: (appId: string) => void;
  buildApp: (prompt: string, connectionId: string | null) => void;
  openAlert: (alert: RootAlert) => void;
  onActivate: (connection: DatabaseConnection) => void;
  openDraft: () => void;
}

export type TableRootItem = Extract<RootItem, { kind: "table" }>;

const targetOf = (connectionId: string, database: string | null = null) => ({
  connectionId,
  database,
});

export const useRootRun = ({
  items,
  ask,
  startLookup,
  preview,
  runWidget,
  openBoard,
  openTable,
  openApp,
  buildApp,
  openAlert,
  onActivate,
  openDraft,
}: UseRootRunOptions) => {
  const { editSql, start, startSql, reopen, lastAnswerId } = ask;
  const previewTable = useCallback(
    ({ schema, table }: TableRootItem) => {
      if (preview) {
        startSql(
          previewSql(preview.dialect, schema, table.name),
          targetOf(preview.connectionId),
          table.name
        );
      }
    },
    [preview, startSql]
  );
  const runItem = useCallback(
    (item: RootItem | null | undefined) => {
      switch (item?.kind) {
        case "ask": {
          start(item.prompt, targetOf(item.connection.id));
          return;
        }
        case "sql": {
          startSql(item.sql, targetOf(item.connection.id));
          return;
        }
        case "lookup": {
          startLookup(item.value, item.connection.id);
          return;
        }
        case "table": {
          if (preview && item.opens) {
            openTable({
              connectionId: preview.connectionId,
              schema: item.schema,
              table: item.table.name,
            });
          } else {
            previewTable(item);
          }
          return;
        }
        case "widget": {
          runWidget(item.widget.id, {});
          return;
        }
        case "board": {
          openBoard(item.board.id);
          return;
        }
        case "mini-app": {
          openApp(item.app.id);
          return;
        }
        case "build-app": {
          buildApp(item.prompt, item.connection.id);
          return;
        }
        case "alert": {
          openAlert(item.alert);
          return;
        }
        case "recent": {
          if (item.ask.origin === "sql") {
            editSql(item.ask.sql, item.ask.connectionId);
            return;
          }
          if (reopen && isShownAnswer(item, lastAnswerId)) {
            reopen();
            return;
          }
          start(
            item.ask.prompt,
            targetOf(item.ask.connectionId, item.ask.database)
          );
          return;
        }
        case "connection": {
          onActivate(item.connection);
          return;
        }
        case "command": {
          item.command.run();
          break;
        }
        case "draft": {
          openDraft();
          break;
        }
        default: {
          break;
        }
      }
    },
    [
      buildApp,
      editSql,
      lastAnswerId,
      onActivate,
      openAlert,
      openApp,
      openBoard,
      openDraft,
      openTable,
      previewTable,
      preview,
      reopen,
      runWidget,
      start,
      startLookup,
      startSql,
    ]
  );
  const runById = useCallback(
    (id: string) => runItem(items.find((item) => item.id === id)),
    [items, runItem]
  );
  return { previewTable, runById, runItem };
};
