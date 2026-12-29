import type { LookupValue } from "@conch/core/client";
import type { LauncherNavigateView } from "@conch/rpc";

import Electrobun, {
  BrowserWindow,
  GlobalShortcut,
  Screen,
  Tray,
  Utils,
} from "electrobun/main";

import type { HotkeyOwner } from "./hotkey-setting.ts";
import type { HotkeyRegistration } from "./launcher-hotkey.ts";
import type { LauncherShell } from "./launcher-shell.ts";
import type { AppRpc } from "./rpc.ts";
import type { TrayStatus } from "./tray-status.ts";

import { createMacAccessibility } from "./accessibility-native.ts";
import { requireAccessibility } from "./accessibility.ts";
import { createSystemHotkey } from "./hotkey-native.ts";
import { blurResponse } from "./launcher-blur.ts";
import {
  heightRoom,
  LAUNCHER_MIN_HEIGHT,
  launcherFrame,
  resizedFrame,
  workAreaForPoint,
} from "./launcher-geometry.ts";
import { createLauncherHotkey } from "./launcher-hotkey.ts";
import { createNavigationGate } from "./launcher-navigation.ts";
import { summonPayload } from "./summon-payload.ts";
import {
  EMPTY_TRAY_STATUS,
  trayActionOf,
  trayIcon,
  trayLabel,
  trayMenu,
  trayMenuFor,
} from "./tray-status.ts";
import { createWindowsHotkey, missingHotkeyNotice } from "./windows-hotkey.ts";

export interface LauncherController extends HotkeyOwner {
  hide(): void;
  markRendererReady(): void;
  navigate(view: LauncherNavigateView): void;
  resize(height: number): void;
  runModal<T>(openPanel: () => Promise<T>): Promise<T>;
  setTrayStatus(status: TrayStatus): void;
  setTrayActivity(line: string | null): void;
  setTrayUpdate(version: string | null): void;
  show(): void;
  toggle(): void;
}

interface CreateLauncherOptions {
  hotkey: string;
  rpc: AppRpc;
  url: string;
  shell: LauncherShell;
  // Called right before the launcher takes the keyboard.
  rememberFocus: () => void;
  releaseFocus: () => void;
  summonOffer: () => LookupValue | null;
  onWatchedOpened: (watchId: string) => void;
  onInstallUpdate: () => void;
  onHotkeyPressed: () => void;
  onOpenWelcome: () => void;
  startHidden: boolean;
}

const IS_WINDOWS = process.platform === "win32";
const TRAY_ICON = trayIcon();

const cursorWorkArea = () => {
  const primary = Screen.getPrimaryDisplay().workArea;
  const workAreas = Screen.getAllDisplays().map((display) => display.workArea);
  return workAreaForPoint(workAreas, Screen.getCursorScreenPoint(), primary);
};

export function createLauncher({
  hotkey,
  rpc,
  url,
  shell,
  rememberFocus,
  releaseFocus,
  summonOffer,
  onWatchedOpened,
  onInstallUpdate,
  onHotkeyPressed,
  onOpenWelcome,
  startHidden,
}: CreateLauncherOptions): LauncherController {
  let contentHeight = LAUNCHER_MIN_HEIGHT;
  let room = heightRoom(cursorWorkArea());
  let modal = false;
  const shownTray = { image: TRAY_ICON.idle, menu: "", title: "" };
  const trayState = {
    agentLine: null as string | null,
    status: EMPTY_TRAY_STATUS,
    updateVersion: null as string | null,
  };

  const window = new BrowserWindow({
    activate: !startHidden,
    frame: launcherFrame(cursorWorkArea(), contentHeight),
    hidden: startHidden || shell.createsHidden,
    rpc,
    title: "Conch",
    titleBarStyle: "hidden",
    transparent: true,
    url,
  });
  window.setAlwaysOnTop(true);
  window.setVisibleOnAllWorkspaces(true);
  shell.adopt(window, () => rpc.send.launcherDismiss({}));
  if (shell.createsHidden && !startHidden) {
    window.show();
  }

  const show = () => {
    const workArea = cursorWorkArea();
    room = heightRoom(workArea);
    rememberFocus();
    shell.place(window, launcherFrame(workArea, contentHeight));
    window.show();
    window.activate();
    shell.summoned(window);
    rpc.send.launcherShown({ ...summonPayload(summonOffer), maxHeight: room });
  };
  // A cold-start blur can hide the panel before the renderer is ready, so
  // delivering a held view shows it again.
  const navigation = createNavigationGate<LauncherNavigateView>((view) => {
    if (!window.isVisible()) {
      show();
    }
    rpc.send.launcherNavigate({ view });
  });

  const tray = new Tray({
    height: TRAY_ICON.size,
    image: TRAY_ICON.idle,
    template: TRAY_ICON.template,
    width: TRAY_ICON.size,
  });
  // Native menu rebuilds are not free; skip them when nothing visible changed.
  const renderTray = () => {
    const { status, agentLine, updateVersion } = trayState;
    const title = trayLabel(status);
    const menu = trayMenuFor(trayMenu(status, agentLine, updateVersion));
    const menuKey = JSON.stringify(menu);
    const image = agentLine ? TRAY_ICON.active : TRAY_ICON.idle;
    if (title !== shownTray.title) {
      tray.setTitle(title);
      shownTray.title = title;
    }
    if (menuKey !== shownTray.menu) {
      tray.setMenu(menu);
      shownTray.menu = menuKey;
    }
    if (image !== shownTray.image) {
      tray.setImage(image);
      shownTray.image = image;
    }
  };
  const setTrayStatus = (status: TrayStatus) => {
    trayState.status = status;
    renderTray();
  };
  const setTrayActivity = (line: string | null) => {
    trayState.agentLine = line;
    renderTray();
  };
  const setTrayUpdate = (version: string | null) => {
    trayState.updateVersion = version;
    renderTray();
  };
  renderTray();

  const toggle = () => {
    if (window.isVisible()) {
      rpc.send.launcherToggle({});
      return;
    }
    show();
  };
  const launcherHotkey = createLauncherHotkey({
    accelerator: hotkey,
    monitor: IS_WINDOWS ? createWindowsHotkey(GlobalShortcut) : GlobalShortcut,
    onPress: () => {
      onHotkeyPressed();
      toggle();
    },
    system: createSystemHotkey(),
  });
  // Only the event monitor needs Accessibility trust to see keys.
  let waitingForTrust = false;
  const trustMonitorWhenNeeded = (registration: HotkeyRegistration) => {
    if (registration !== "monitor" || waitingForTrust) {
      return;
    }
    const accessibility = createMacAccessibility();
    if (accessibility) {
      waitingForTrust = true;
      requireAccessibility(accessibility, launcherHotkey.reregisterMonitor);
    }
  };

  const controller: LauncherController = {
    changeHotkey: (accelerator) => {
      const change = launcherHotkey.change(accelerator);
      if (change.ok) {
        trustMonitorWhenNeeded(change.registration);
      }
      return change;
    },
    hide: () => shell.hide(window, releaseFocus),
    hotkeyAccelerator: () => launcherHotkey.current().accelerator,
    markRendererReady: navigation.markReady,
    navigate: (view) => {
      if (!window.isVisible()) {
        show();
      }
      navigation.navigate(view);
    },
    pauseHotkey: launcherHotkey.pause,
    resize: (height) => {
      const frame = resizedFrame(window.getFrame(), height, room);
      contentHeight = frame.height;
      window.setFrame(frame.x, frame.y, frame.width, frame.height);
    },
    runModal: async (openPanel) => {
      modal = true;
      window.setAlwaysOnTop(false);
      try {
        return await openPanel();
      } finally {
        window.setAlwaysOnTop(true);
        window.activate();
        modal = false;
      }
    },
    setTrayActivity,
    setTrayStatus,
    setTrayUpdate,
    show,
    toggle,
  };

  window.on("blur", () => {
    if (!shell.hasLostFocus(window)) {
      return;
    }
    const response = blurResponse({
      modal,
      rendererReady: navigation.isReady(),
      visible: window.isVisible(),
    });
    if (response === "dismiss") {
      rpc.send.launcherDismiss({});
    } else if (response === "hide") {
      controller.hide();
    }
  });

  const registration = launcherHotkey.start();
  console.info(`[launcher] hotkey ${hotkey}: ${registration}`);
  trustMonitorWhenNeeded(registration);
  if (IS_WINDOWS && registration === "failed") {
    Utils.showNotification(missingHotkeyNotice(hotkey));
  }

  tray.on("tray-clicked", (event) => {
    const action = trayActionOf(event);
    switch (action?.kind) {
      case "open": {
        show();
        break;
      }
      case "settings": {
        controller.navigate("settings");
        break;
      }
      case "quit": {
        Utils.quit();
        break;
      }
      case "update": {
        onInstallUpdate();
        break;
      }
      case "watches": {
        controller.navigate("watches");
        break;
      }
      case "welcome": {
        onOpenWelcome();
        break;
      }
      case "open-watched": {
        controller.navigate({ kind: "widget-run", widgetId: action.widgetId });
        onWatchedOpened(action.watchId);
        break;
      }
      default: {
        break;
      }
    }
  });

  if (IS_WINDOWS) {
    // The icon of a finished process stays in the taskbar until it is hovered.
    Electrobun.events.on("beforeQuit", () => tray.remove());
  }
  Utils.setDockIconVisible(false);
  // macOS re-shows the Dock icon when the app is reopened from Finder/Spotlight.
  Electrobun.events.on("reopen", () => {
    Utils.setDockIconVisible(false);
    show();
  });

  return controller;
}
