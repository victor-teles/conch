import { supportsTableRows } from "@conch/core/client";
import {
  SAMPLE_CONNECTION_ID,
  SAMPLE_QUESTIONS,
  sampleQuestionOf,
} from "@conch/rpc";
import { useMemo } from "react";

import type { DatabaseConnection } from "@/lib/connections";
import type { Board, LookupValue } from "@/lib/ipc";

import { useExperimental } from "@/components/experimental/experimental-provider";
import { useConnections } from "@/components/launcher/connections/connections-provider";
import { parseLauncherInput } from "@/components/launcher/input-mode";
import {
  aiSetupCommand,
  fallbackCommands,
  rootCommands,
} from "@/components/launcher/root-commands";
import {
  catalogTables,
  searchTables,
} from "@/components/launcher/schema/table-search";
import { useTableCatalog } from "@/components/launcher/schema/use-table-catalog";
import { useMiniApps } from "@/components/mini-app/mini-apps-provider";
import { useAlerts } from "@/components/watches/use-alerts";
import { useWidgets } from "@/components/widgets/widgets-provider";
import { isSqlDatabase } from "@/lib/connections";
import { keyText } from "@/lib/key-labels";

import type { ModeView } from "./mode-items";
import type { Examples } from "./root-items";
import type { RootNavigation } from "./root-view";
import type { PreviewTarget } from "./use-root-run";

import { modeView } from "./mode-items";
import { buildRootSections, flattenSections } from "./root-items";
import { useAiReadiness } from "./use-ai-readiness";

type CommandNavigation = Pick<
  RootNavigation,
  | "openSettings"
  | "openHistory"
  | "dismiss"
  | "editConnection"
  | "newBoard"
  | "buildApp"
  | "newSourceWidget"
  | "openActivity"
  | "openEditor"
  | "openImport"
  | "openThemes"
> & {
  addSample: (() => void) | null;
  openWelcome: () => void;
  sendFeedback: () => void;
  revealLog: () => void;
  exportAll: () => void;
  startMode: (prefix: string) => void;
};

interface UseRootSectionsOptions {
  query: string;
  boards: readonly Board[];
  navigate: CommandNavigation;
  offer: LookupValue | null;
  askWith?: DatabaseConnection | null;
}

const APP_WORDS = new Set(["app", "apps"]);

// With no apps yet, typing "app" explains how to make one.
const appsNote = (query: string, count: number, offered: boolean) =>
  offered && count === 0 && APP_WORDS.has(query.trim().toLowerCase())
    ? {
        text: keyText("Describe a tool and press ↵ on Build an app"),
        tone: "tip" as const,
      }
    : null;

const examplesFor = (
  connection: DatabaseConnection | null,
  aiReady: boolean | null
): Examples | null =>
  aiReady === false && connection?.id === SAMPLE_CONNECTION_ID
    ? { connection, questions: SAMPLE_QUESTIONS }
    : null;

const askTargetFor = ({
  aiReady,
  connection,
  query,
}: {
  aiReady: boolean | null;
  connection: DatabaseConnection | null;
  query: string;
}): DatabaseConnection | null => {
  const canAsk =
    aiReady === true ||
    (aiReady === false &&
      connection !== null &&
      sampleQuestionOf(connection.id, query) !== null);
  return canAsk ? connection : null;
};

export const useRootSections = ({
  query,
  boards,
  navigate,
  offer,
  askWith = null,
}: UseRootSectionsOptions) => {
  const { state, activeConnection } = useConnections();
  const aiReady = useAiReadiness();
  const { widgets, recents } = useWidgets();
  const { apps } = useMiniApps();
  const experimental = useExperimental();
  const showActivity = experimental.enabled || experimental.hasActivity;
  const {
    openSettings,
    openHistory,
    dismiss,
    editConnection,
    newBoard,
    buildApp,
    newSourceWidget,
    openActivity,
    openEditor,
    openImport,
    openThemes,
    addSample,
    openWelcome,
    sendFeedback,
    revealLog,
    exportAll,
    startMode,
  } = navigate;
  const activeId = activeConnection?.id ?? null;
  const { alerts } = useAlerts();

  const sqlConnection =
    activeConnection && isSqlDatabase(activeConnection.type)
      ? activeConnection
      : null;
  const sqlConnectionId = sqlConnection?.id ?? null;
  const editActive = useMemo(
    () => (sqlConnectionId ? () => openEditor(sqlConnectionId) : null),
    [openEditor, sqlConnectionId]
  );

  const commands = useMemo(
    () =>
      rootCommands({
        addConnection: () => editConnection(null),
        addSample,
        dismiss,
        exportAll,
        newApp: experimental.enabled ? () => buildApp("", activeId) : null,
        newBoard,
        newSourceWidget: experimental.enabled ? newSourceWidget : null,
        openActivity: showActivity ? openActivity : null,
        openEditor: editActive,
        openHistory,
        openImport,
        openSettings,
        openThemes,
        openWelcome,
        revealLog,
        sendFeedback,
        startMode,
      }),
    [
      activeId,
      addSample,
      buildApp,
      dismiss,
      editActive,
      editConnection,
      experimental.enabled,
      exportAll,
      newBoard,
      newSourceWidget,
      openActivity,
      openHistory,
      openImport,
      openSettings,
      openThemes,
      openWelcome,
      revealLog,
      sendFeedback,
      showActivity,
      startMode,
    ]
  );

  const input = useMemo(() => parseLauncherInput(query), [query]);
  const tableConnection = input.mode === "table" ? sqlConnection : null;
  const canFindTable = sqlConnection !== null;
  const fallbacks = useMemo(
    () =>
      fallbackCommands(query, {
        findTable: canFindTable ? (text) => startMode(`#${text}`) : null,
        searchHistory: openHistory,
      }),
    [canFindTable, openHistory, query, startMode]
  );
  const { catalog, retry } = useTableCatalog(tableConnection);
  const peek = catalog.status === "ready" ? catalog.peek : null;
  const tables = useMemo(
    () =>
      peek && input.mode === "table"
        ? searchTables(catalogTables(peek.schema), input.needle)
        : [],
    [input, peek]
  );

  const examples = examplesFor(activeConnection, aiReady);
  const askTarget = askTargetFor({
    aiReady,
    connection: askWith ?? activeConnection,
    query,
  });

  const view: ModeView =
    input.mode === "search"
      ? {
          note: appsNote(query, apps.length, experimental.enabled),
          sections: buildRootSections({
            aiSetup:
              aiReady === false && !askTarget
                ? aiSetupCommand(openSettings)
                : null,
            alerts,
            apps,
            askWith: askTarget,
            boards,
            commands,
            connections: state.connections,
            draft: state.draft,
            examples,
            fallbacks,
            lookup: input.lookup,
            lookupWith: sqlConnection,
            offer,
            offerBuildApp: experimental.enabled,
            query,
            recents,
            widgets,
          }),
        }
      : modeView({
          active: activeConnection,
          connections: state.connections,
          input,
          tables,
          tablesOpen: supportsTableRows(peek?.dialect ?? null),
        });

  const preview: PreviewTarget | null =
    tableConnection && peek
      ? { connectionId: tableConnection.id, dialect: peek.dialect }
      : null;

  return {
    ...view,
    input,
    items: flattenSections(view.sections),
    openEditor: editActive,
    query,
    tables: tableConnection ? { catalog, preview, retry } : null,
  };
};

export type RootSectionsView = ReturnType<typeof useRootSections>;
