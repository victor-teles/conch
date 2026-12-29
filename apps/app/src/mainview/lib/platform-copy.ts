import type { Platform } from "./platform";

import { getPlatform } from "./platform";

interface PlatformCopy {
  fileManager: string;
  thisComputer: string;
  yourComputer: string;
  tray: string;
  trayValue: string;
  startupSettings: string;
  startupSettingsButton: string;
}

const COPY: Record<Platform, PlatformCopy> = {
  linux: {
    fileManager: "Files",
    startupSettings: "your desktop’s startup settings",
    startupSettingsButton: "Open Startup Settings",
    thisComputer: "this computer",
    tray: "system tray",
    trayValue: "Its value shows on the system tray icon.",
    yourComputer: "your desktop",
  },
  mac: {
    fileManager: "Finder",
    startupSettings: "System Settings → General → Login Items",
    startupSettingsButton: "Open Login Items",
    thisComputer: "this Mac",
    tray: "menu bar",
    trayValue: "Its value sits next to the menu bar icon.",
    yourComputer: "your Mac",
  },
  windows: {
    fileManager: "File Explorer",
    startupSettings: "Windows Settings → Apps → Startup",
    startupSettingsButton: "Open Startup Apps",
    thisComputer: "this PC",
    tray: "system tray",
    trayValue: "Its value shows on the system tray icon.",
    yourComputer: "Windows",
  },
};

// Names each system gives the things Conch talks about. Call it while
// rendering, not at module scope.
export const platformCopy = (): PlatformCopy => COPY[getPlatform()];
