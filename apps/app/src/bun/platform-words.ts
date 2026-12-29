export interface PlatformWords {
  openTray: string;
  pinnedPlace: string;
  hotkeyRefused: string;
  hotkeyNeedsModifier: string;
}

const MACOS: PlatformWords = {
  hotkeyNeedsModifier:
    "Add ⌘, ⌥ or ⌃ so the shortcut doesn’t get in the way of typing.",
  hotkeyRefused: "macOS wouldn’t let Conch use that shortcut. Choose another.",
  openTray: "Open the menu bar",
  pinnedPlace: "in the menu bar",
};

const WINDOWS: PlatformWords = {
  hotkeyNeedsModifier:
    "Add Ctrl or Alt so the shortcut doesn’t get in the way of typing.",
  hotkeyRefused:
    "Windows or another app already uses that shortcut. Choose another.",
  openTray: "Click the Conch icon in the taskbar",
  pinnedPlace: "on the taskbar icon",
};

export const platformWords = (
  platform: NodeJS.Platform = process.platform
): PlatformWords => (platform === "win32" ? WINDOWS : MACOS);
