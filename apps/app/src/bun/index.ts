// Don't import @conch/core here: evaluating its WASM top-level await before electrobun/main deadlocks the worker.
import "./boot-log.ts";
import Electrobun, { ApplicationMenu, Updater, Utils } from "electrobun/main";

import type { LauncherController } from "./launcher.ts";
import type { PanelWindows } from "./panel-windows.ts";

import { migrateAppData } from "./app-data.ts";
import { createAppActivation } from "./app-hide-native.ts";
import { focusAfterLauncherHides } from "./focus-policy.ts";
import { readLauncherHotkey } from "./launcher-config.ts";
import {
  createWindowsLauncherShell,
  plainLauncherShell,
} from "./launcher-shell.ts";
import { createLauncher } from "./launcher.ts";
import { createLinkRouter, urlOfOpenEvent } from "./link-router.ts";
import { surviveUncaughtErrors } from "./log-file.ts";
import { APPLICATION_MENU, MENU_ACTIONS } from "./menu.ts";
import { createPanelWindows } from "./panel-windows.ts";
import { createAppRpcs } from "./rpc.ts";
import { openSingleInstance } from "./single-instance-native.ts";
import { LAUNCHER_URL } from "./window.ts";
import { openWindowsDesktop } from "./windows-desktop-native.ts";
import { createFocusReturn } from "./windows-focus.ts";

const menuActionOf = (event: unknown): string | undefined =>
  (event as { data?: { action?: string } }).data?.action;

const IS_WINDOWS = process.platform === "win32";

const claimWindowsInstance = async () => {
  const { channel } = await Updater.getLocalInfo();
  const instance = openSingleInstance(`dev.useconch.app.${channel}`);
  return { instance, isFirst: (await instance?.claim()) ?? true };
};

async function main(): Promise<void> {
  surviveUncaughtErrors(process);
  let launcher: LauncherController | null = null;
  let rpcs: ReturnType<typeof createAppRpcs> | null = null;
  const links = createLinkRouter({
    launcher: () => launcher,
    log: (route) => console.info(`[link] ${route}`),
    openBoardWindow: async (boardId) =>
      rpcs ? await rpcs.openBoardWindow(boardId) : "missing",
  });
  // A cold-start link arrives once; it is lost unless this runs before the first await.
  Electrobun.events.on("open-url", (event) => {
    const url = urlOfOpenEvent(event);
    if (url !== null) {
      links.handle(url);
    }
  });

  const { instance, isFirst } = IS_WINDOWS
    ? await claimWindowsInstance()
    : { instance: null, isFirst: true };
  if (!isFirst) {
    console.info("[launch] Conch is already running; asked it to show");
    Utils.quit();
    return;
  }

  await migrateAppData();
  let windows: PanelWindows | null = null;
  let returnWindowKey: string | null = null;
  const desktop = openWindowsDesktop();
  const focusReturn = desktop && createFocusReturn(desktop);
  const activation = focusReturn ?? createAppActivation();

  rpcs = createAppRpcs({
    launcher: () => launcher,
    panelWindows: () => windows,
    returnFocusTo: (key) => {
      returnWindowKey = key;
    },
    toggleLauncherFrom: (key) => {
      returnWindowKey = key;
      launcher?.toggle();
    },
  });
  windows = createPanelWindows({
    baseUrl: LAUNCHER_URL,
    createRpc: rpcs.createWindowRpc,
    desktop,
    now: () => Date.now(),
    onClosed: (ref) => {
      if (ref.kind === "welcome") {
        rpcs?.onboarding.windowClosed();
      }
    },
    releaseRpc: rpcs.releaseWindowRpc,
  });
  const welcome = await rpcs.onboarding.decideAtLaunch();

  const releaseFocus = () => {
    const next = windows
      ? focusAfterLauncherHides(windows.state(returnWindowKey))
      : ({ kind: "hide" } as const);
    returnWindowKey = null;
    switch (next.kind) {
      case "activate": {
        windows?.activate(next.windowKey);
        break;
      }
      case "deactivate": {
        activation?.deactivate();
        break;
      }
      case "hide": {
        activation?.hide();
        break;
      }
      default: {
        break;
      }
    }
  };

  try {
    launcher = createLauncher({
      hotkey: await readLauncherHotkey(),
      // A system hot key fires while a board has focus, with no renderer to forward it.
      onHotkeyPressed: () => {
        returnWindowKey =
          windows?.state(returnWindowKey).focusedWindowKey ?? returnWindowKey;
      },
      onInstallUpdate: rpcs.background.installUpdate,
      onOpenWelcome: rpcs.onboarding.open,
      onWatchedOpened: rpcs.background.acknowledge,
      releaseFocus,
      rememberFocus: () => focusReturn?.remember(),
      rpc: rpcs.launcherRpc,
      shell: IS_WINDOWS
        ? createWindowsLauncherShell(desktop)
        : plainLauncherShell,
      startHidden: welcome === "open",
      summonOffer: rpcs.summonOffer,
      url: LAUNCHER_URL,
    });
  } catch (error) {
    console.error("[launcher] failed to start", error);
    return;
  }
  links.flush();
  instance?.onRing(() => launcher?.show());
  if (welcome === "open") {
    await rpcs.onboarding.open();
  }

  // Windows would draw it as a menu bar inside the launcher and every board.
  if (!IS_WINDOWS) {
    ApplicationMenu.setApplicationMenu(APPLICATION_MENU);
  }
  ApplicationMenu.on("application-menu-clicked", (event) => {
    if (menuActionOf(event) === MENU_ACTIONS.settings) {
      launcher?.navigate("settings");
    }
  });

  Electrobun.events.on("beforeQuit", rpcs.background.stop);
  await rpcs.background.start();
}

// oxlint-disable-next-line jest/require-hook
main();
