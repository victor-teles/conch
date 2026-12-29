const WELCOME_CONTENT = { height: 560, width: 640 } as const;
// The title bar and the thin borders of a window that can't be resized, which
// Windows counts in the frame.
const WINDOWS_FRAME = { height: 29, width: 6 } as const;

// Electrobun's "hiddenInset" has no close or minimize button on Windows.
export const panelTitleBarStyle = (
  platform: NodeJS.Platform = process.platform
): "default" | "hiddenInset" =>
  platform === "win32" ? "default" : "hiddenInset";

export const welcomeWindowSize = (
  platform: NodeJS.Platform = process.platform
): { height: number; width: number } =>
  platform === "win32"
    ? {
        height: WELCOME_CONTENT.height + WINDOWS_FRAME.height,
        width: WELCOME_CONTENT.width + WINDOWS_FRAME.width,
      }
    : WELCOME_CONTENT;
