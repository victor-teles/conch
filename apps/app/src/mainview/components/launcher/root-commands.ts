import type { LucideIcon } from "lucide-react";

import {
  ActivityIcon,
  AppWindowIcon,
  ArrowLeftRightIcon,
  CompassIcon,
  DatabaseZapIcon,
  DownloadIcon,
  EyeOffIcon,
  HistoryIcon,
  KeyRoundIcon,
  LayoutGridIcon,
  MessageSquareIcon,
  PaletteIcon,
  PlugIcon,
  PlusIcon,
  ScrollTextIcon,
  SlidersHorizontalIcon,
  SquarePenIcon,
  SquareTerminalIcon,
  TableIcon,
  UploadIcon,
} from "lucide-react";

import type { Ranked } from "@/lib/fuzzy-match";

import { rankByTerms } from "@/lib/fuzzy-match";
import { keyText } from "@/lib/key-labels";
import { platformCopy } from "@/lib/platform-copy";

import { SQL_PREFIX } from "./input-mode";

export interface LauncherCommand {
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  actionLabel: string;
  shortcut?: readonly string[];
  keywords?: readonly string[];
  prefix?: string;
  run: () => void;
}

interface RootCommandHandlers {
  addSample: (() => void) | null;
  addConnection: () => void;
  newBoard: () => void;
  newApp: (() => void) | null;
  newSourceWidget: (() => void) | null;
  openActivity: (() => void) | null;
  openEditor: (() => void) | null;
  openHistory: () => void;
  openSettings: () => void;
  openThemes: () => void;
  openWelcome: () => void;
  sendFeedback: () => void;
  revealLog: () => void;
  exportAll: () => void;
  openImport: () => void;
  dismiss: () => void;
  startMode: (prefix: string) => void;
}

const sampleCommand = (run: () => void): LauncherCommand => ({
  actionLabel: "Add",
  icon: DatabaseZapIcon,
  id: "add-sample-database",
  keywords: ["sample", "demo", "example", "try", "test", "data"],
  run,
  subtitle: "A small store to ask questions of, with three widgets",
  title: "Try the Sample Database",
});

const newAppCommand = (run: () => void): LauncherCommand => ({
  actionLabel: "Build",
  icon: AppWindowIcon,
  id: "new-app",
  keywords: ["app", "tool", "panel", "build", "mini"],
  run,
  subtitle: keyText("Describe a small tool and press ↵ on Build an app"),
  title: "New App",
});

const sourceWidgetCommand = (run: () => void): LauncherCommand => ({
  actionLabel: "Choose",
  icon: PlugIcon,
  id: "new-source-widget",
  keywords: ["widget", "mcp", "http", "api", "source", "stripe", "github"],
  run,
  subtitle: "From an MCP server or an HTTP API",
  title: "New Widget from a Source…",
});

const editorCommand = (run: () => void): LauncherCommand => ({
  actionLabel: "Open",
  icon: SquarePenIcon,
  id: "sql-editor",
  keywords: [
    "sql",
    "query",
    "write",
    "script",
    "transaction",
    "insert",
    "update",
    "delete",
  ],
  run,
  shortcut: ["⌘", "E"],
  subtitle: "Several statements, completion and transactions",
  title: "SQL Editor",
});

const activityCommand = (run: () => void): LauncherCommand => ({
  actionLabel: "Open",
  icon: ActivityIcon,
  id: "activity",
  keywords: ["audit", "log", "writes", "actions", "ran"],
  run,
  subtitle: "Writes and links you ran, in a verified log",
  title: "Activity",
});

const offered = (
  run: (() => void) | null,
  command: (run: () => void) => LauncherCommand
): LauncherCommand[] => (run ? [command(run)] : []);

export const rootCommands = ({
  addSample,
  addConnection,
  newBoard,
  newApp,
  newSourceWidget,
  openActivity,
  openEditor,
  openHistory,
  openSettings,
  openThemes,
  openWelcome,
  sendFeedback,
  revealLog,
  exportAll,
  openImport,
  dismiss,
  startMode,
}: RootCommandHandlers): LauncherCommand[] => [
  {
    actionLabel: "Add",
    icon: PlusIcon,
    id: "add-connection",
    keywords: ["new", "database", "connect", "postgres", "mysql", "sqlite"],
    run: addConnection,
    subtitle: "PostgreSQL, MySQL, SQLite and more",
    title: "Add Connection",
  },
  ...offered(addSample, sampleCommand),
  {
    actionLabel: "Create",
    icon: LayoutGridIcon,
    id: "new-board",
    keywords: ["board", "dashboard", "grid", "tiles"],
    run: newBoard,
    subtitle: "A live grid of widgets with shared inputs",
    title: "New Board",
  },
  ...offered(newApp, newAppCommand),
  ...offered(newSourceWidget, sourceWidgetCommand),
  {
    actionLabel: "Start",
    icon: SquareTerminalIcon,
    id: "run-sql",
    keywords: ["sql", "query", "select", "raw"],
    prefix: ">",
    run: () => startMode(SQL_PREFIX),
    subtitle: "Read-only, without the AI",
    title: "Run SQL",
  },
  ...offered(openEditor, editorCommand),
  {
    actionLabel: "Start",
    icon: TableIcon,
    id: "browse-tables",
    keywords: ["table", "schema", "columns", "peek"],
    prefix: "#",
    run: () => startMode("#"),
    subtitle: "Columns, keys and a row preview",
    title: "Browse Tables",
  },
  {
    actionLabel: "Start",
    icon: ArrowLeftRightIcon,
    id: "switch-connection",
    keywords: ["connection", "database", "use", "change"],
    prefix: "@",
    run: () => startMode("@"),
    subtitle: "Ask or browse another database",
    title: "Switch Connection",
  },
  {
    actionLabel: "Open",
    icon: HistoryIcon,
    id: "history",
    keywords: ["history", "recent", "past", "asks"],
    run: openHistory,
    shortcut: ["⌘", "Y"],
    subtitle: "Every question you've asked",
    title: "Search History",
  },
  ...offered(openActivity, activityCommand),
  {
    actionLabel: "Open",
    icon: SlidersHorizontalIcon,
    id: "settings",
    keywords: ["preferences", "hotkey", "appearance", "ai", "model"],
    run: openSettings,
    shortcut: ["⌘", ","],
    subtitle: "AI provider, hotkey and appearance",
    title: "Settings",
  },
  {
    actionLabel: "Open",
    icon: PaletteIcon,
    id: "themes",
    keywords: ["theme", "appearance", "color", "dark", "light"],
    run: openThemes,
    subtitle: "Pick one for dark and one for light, or make your own",
    title: "Themes",
  },
  {
    actionLabel: "Export",
    icon: DownloadIcon,
    id: "export-bundle",
    keywords: ["share", "backup", "save", "file", "json"],
    run: exportAll,
    subtitle: "Saves a .conch.json to Downloads",
    title: "Export Widgets and Boards",
  },
  {
    actionLabel: "Import",
    icon: UploadIcon,
    id: "import-bundle",
    keywords: ["share", "restore", "load", "file", "json", "clipboard"],
    run: openImport,
    subtitle: "From the clipboard or a .conch.json file",
    title: "Import Widgets and Boards…",
  },
  {
    actionLabel: "Open",
    icon: CompassIcon,
    id: "set-up",
    keywords: ["welcome", "onboarding", "setup", "start", "tour"],
    run: openWelcome,
    subtitle: "Hotkey, database and AI provider, step by step",
    title: "Set Up Conch…",
  },
  {
    actionLabel: "Open",
    icon: MessageSquareIcon,
    id: "send-feedback",
    keywords: ["bug", "problem", "report", "issue", "crash", "idea", "help"],
    run: sendFeedback,
    subtitle: "Opens a GitHub issue with your version filled in",
    title: "Send Feedback",
  },
  {
    actionLabel: "Reveal",
    icon: ScrollTextIcon,
    id: "reveal-log",
    keywords: ["log", "crash", "bug", "error", "debug", "diagnose"],
    run: revealLog,
    subtitle: `Shows conch.log in ${platformCopy().fileManager}, to attach to a bug report`,
    title: "Reveal Log",
  },
  {
    actionLabel: "Hide",
    icon: EyeOffIcon,
    id: "hide",
    keywords: ["close", "dismiss"],
    run: dismiss,
    shortcut: ["esc"],
    subtitle: "Return to what you were doing",
    title: "Hide Launcher",
  },
];

interface FallbackHandlers {
  searchHistory: (query: string) => void;
  findTable: ((query: string) => void) | null;
}

// Where a query that matched nothing (or not enough) can still go.
export const fallbackCommands = (
  query: string,
  { searchHistory, findTable }: FallbackHandlers
): LauncherCommand[] => {
  const text = query.trim();
  if (!text) {
    return [];
  }
  const history: LauncherCommand = {
    actionLabel: "Search",
    icon: HistoryIcon,
    id: "fallback-history",
    run: () => searchHistory(text),
    subtitle: "Past asks that mention it",
    title: "Search History",
  };
  return findTable
    ? [
        history,
        {
          actionLabel: "Find",
          icon: TableIcon,
          id: "fallback-table",
          run: () => findTable(text),
          subtitle: "Tables in the active connection",
          title: "Find Table",
        },
      ]
    : [history];
};

export const aiSetupCommand = (openSettings: () => void): LauncherCommand => ({
  actionLabel: "Open Settings",
  icon: KeyRoundIcon,
  id: "ai-setup",
  run: openSettings,
  subtitle: "Questions need a model to answer them",
  title: "Set up an AI provider to ask questions →",
});

const termsOf = (command: LauncherCommand) => [
  command.title,
  ...(command.keywords ?? []),
];

export const rankCommands = (
  commands: readonly LauncherCommand[],
  query: string
): Ranked<LauncherCommand>[] => rankByTerms(commands, query, termsOf);

export const filterCommands = (
  commands: readonly LauncherCommand[],
  query: string
): LauncherCommand[] =>
  rankCommands(commands, query).map((entry) => entry.item);
