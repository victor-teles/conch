import type { MenuItemConfig } from "electrobun/main";

import { timeAgo } from "@conch/rpc";
import { z } from "zod";

export const TRAY_ACTIONS = {
  open: "launcher:open",
  openWatched: "watch:open",
  quit: "launcher:quit",
  settings: "launcher:settings",
  update: "launcher:update",
  watches: "watch:list",
  welcome: "launcher:welcome",
} as const;

export const MAX_TITLE_LENGTH = 10;
export const MAX_TRAY_ALERTS = 5;
export const STALE_AFTER_INTERVALS = 3;

export interface PinnedStatus {
  watchId: string;
  widgetId: string;
  widgetName: string;
  display: string | null;
  lastSuccessAt: number | null;
  lastAttemptAt: number | null;
  failing: boolean;
  intervalMs: number;
}

export interface TrayAlert {
  watchId: string;
  widgetId: string;
  label: string;
  firedAt: number;
}

export interface TrayStatus {
  now: number;
  pinned: PinnedStatus | null;
  alerts: readonly TrayAlert[];
  watching: number;
  paused: boolean;
}

export const EMPTY_TRAY_STATUS: TrayStatus = {
  alerts: [],
  now: 0,
  paused: false,
  pinned: null,
  watching: 0,
};

const ellipsize = (text: string): string =>
  text.length > MAX_TITLE_LENGTH
    ? `${text.slice(0, MAX_TITLE_LENGTH - 1)}…`
    : text;

const isFresh = (pinned: PinnedStatus, now: number): boolean =>
  pinned.lastSuccessAt !== null &&
  now - pinned.lastSuccessAt <= STALE_AFTER_INTERVALS * pinned.intervalMs;

export const trayTitle = ({ pinned, now }: TrayStatus): string => {
  if (!pinned) {
    return "";
  }
  return pinned.display !== null && isFresh(pinned, now)
    ? ellipsize(pinned.display)
    : "—";
};

const pinnedLine = (pinned: PinnedStatus, status: TrayStatus): string => {
  const parts = [pinned.widgetName];
  if (status.paused) {
    parts.push("watching paused");
  } else if (pinned.failing) {
    parts.push("couldn't refresh");
  } else {
    parts.push(pinned.display ?? "waiting for the first run");
  }
  const at = pinned.failing ? pinned.lastAttemptAt : pinned.lastSuccessAt;
  if (at !== null) {
    parts.push(timeAgo(at, status.now));
  }
  return parts.join(" · ");
};

const openItem = (
  label: string,
  target: { watchId: string; widgetId: string }
): MenuItemConfig => ({
  action: TRAY_ACTIONS.openWatched,
  data: target,
  label,
  type: "normal",
});

const watchingLabel = ({ watching, paused }: TrayStatus): string => {
  const count = watching === 1 ? "1 widget" : `${watching} widgets`;
  return paused ? `Watching paused · ${count}…` : `Watching ${count}…`;
};

const BASE_MENU: MenuItemConfig[] = [
  { action: TRAY_ACTIONS.open, label: "Open Launcher", type: "normal" },
  { action: TRAY_ACTIONS.settings, label: "Settings…", type: "normal" },
  { action: TRAY_ACTIONS.welcome, label: "Set Up Conch…", type: "normal" },
  { type: "separator" },
  { action: TRAY_ACTIONS.quit, label: "Quit Conch", type: "normal" },
];

export interface TrayIcon {
  active: string;
  idle: string;
  size: number;
  template: boolean;
}

const MACOS_ICON: TrayIcon = {
  active: "views://assets/tray-active-template.png",
  idle: "views://assets/tray-template.png",
  size: 18,
  template: true,
};

// Windows loads only .ico files and has no template images, so one colored
// mark reads on light and dark taskbars. It has no active form: agents (MCP)
// are off there.
const WINDOWS_ICON: TrayIcon = {
  active: "views://assets/tray.ico",
  idle: "views://assets/tray.ico",
  size: 32,
  template: false,
};

export const trayIcon = (
  platform: NodeJS.Platform = process.platform
): TrayIcon => (platform === "win32" ? WINDOWS_ICON : MACOS_ICON);

// The Mac draws this text beside the icon; Windows shows it as the tooltip,
// which should name the app too.
export const trayLabel = (
  status: TrayStatus,
  platform: NodeJS.Platform = process.platform
): string => {
  const title = trayTitle(status);
  if (platform !== "win32") {
    return title;
  }
  return title === "" ? "Conch" : `Conch · ${title}`;
};

const updateItem = (version: string): MenuItemConfig => ({
  action: TRAY_ACTIONS.update,
  label: `Restart to Update to ${version}`,
  type: "normal",
});

export const trayMenu = (
  status: TrayStatus,
  agentLine: string | null = null,
  updateVersion: string | null = null
): MenuItemConfig[] => {
  const { pinned, alerts, now } = status;
  const watchItems: MenuItemConfig[] = updateVersion
    ? [updateItem(updateVersion)]
    : [];
  if (agentLine) {
    watchItems.push({ enabled: false, label: agentLine, type: "normal" });
  }
  if (pinned) {
    watchItems.push(
      {
        enabled: false,
        label: pinnedLine(pinned, status),
        type: "normal",
      },
      openItem(`Open ${pinned.widgetName}`, pinned)
    );
  }
  for (const alert of alerts.slice(0, MAX_TRAY_ALERTS)) {
    watchItems.push(
      openItem(`${alert.label} · ${timeAgo(alert.firedAt, now)}`, alert)
    );
  }
  if (status.watching > 0) {
    watchItems.push({
      action: TRAY_ACTIONS.watches,
      label: watchingLabel(status),
      type: "normal",
    });
  }
  return watchItems.length > 0
    ? [...watchItems, { type: "separator" }, ...BASE_MENU]
    : BASE_MENU;
};

// Windows reads "&" in a menu as "underline the next letter".
export const trayMenuFor = (
  menu: MenuItemConfig[],
  platform: NodeJS.Platform = process.platform
): MenuItemConfig[] =>
  platform === "win32"
    ? menu.map((item) =>
        "label" in item && item.label
          ? { ...item, label: item.label.replaceAll("&", "&&") }
          : item
      )
    : menu;

export type TrayAction =
  | { kind: "open" }
  | { kind: "settings" }
  | { kind: "quit" }
  | { kind: "update" }
  | { kind: "watches" }
  | { kind: "welcome" }
  | { kind: "open-watched"; watchId: string; widgetId: string };

const Target = z.object({
  watchId: z.string().min(1).max(100),
  widgetId: z.string().min(1).max(100),
});

const TrayClick = z.object({
  data: z.object({ action: z.string(), data: z.unknown().optional() }),
});

export const trayActionOf = (event: unknown): TrayAction | null => {
  const click = TrayClick.safeParse(event);
  if (!click.success) {
    return null;
  }
  const { action, data } = click.data.data;
  switch (action) {
    case TRAY_ACTIONS.open: {
      return { kind: "open" };
    }
    case TRAY_ACTIONS.settings: {
      return { kind: "settings" };
    }
    case TRAY_ACTIONS.quit: {
      return { kind: "quit" };
    }
    case TRAY_ACTIONS.update: {
      return { kind: "update" };
    }
    case TRAY_ACTIONS.watches: {
      return { kind: "watches" };
    }
    case TRAY_ACTIONS.welcome: {
      return { kind: "welcome" };
    }
    case TRAY_ACTIONS.openWatched: {
      const target = Target.safeParse(data);
      return target.success ? { kind: "open-watched", ...target.data } : null;
    }
    default: {
      return null;
    }
  }
};
