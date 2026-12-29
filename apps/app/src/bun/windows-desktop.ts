// Window handles are opaque 64-bit values, not addresses, so they stay bigints.
export type WindowHandle = bigint;

export interface WindowsDesktop {
  foreground(): WindowHandle | null;
  // False when Windows refuses, e.g. because another app holds the foreground.
  focus(handle: WindowHandle): boolean;
  isOpen(handle: WindowHandle): boolean;
  isOurs(handle: WindowHandle): boolean;
  isTaskbar(handle: WindowHandle): boolean;
  hideFromTaskbar(handle: WindowHandle): void;
  fixSize(handle: WindowHandle): void;
  // Without one the title bar shows the icon of an unknown program.
  setIcon(handle: WindowHandle, iconPath: string): void;
}

const WS_EX_TOOLWINDOW = 0x80n;
const WS_EX_APPWINDOW = 0x4_00_00n;

// A tool window has no taskbar button, no Alt+Tab entry and shows on every
// virtual desktop.
export const withoutTaskbarButton = (exStyle: bigint): bigint =>
  // oxlint-disable-next-line no-bitwise -- window styles are a bitmask
  (exStyle & ~WS_EX_APPWINDOW) | WS_EX_TOOLWINDOW;

const WS_THICKFRAME = 0x4_00_00n;
const WS_MAXIMIZEBOX = 0x1_00_00n;

export const withFixedSize = (style: bigint): bigint =>
  // oxlint-disable-next-line no-bitwise -- window styles are a bitmask
  style & ~(WS_THICKFRAME | WS_MAXIMIZEBOX);

const TASKBAR_CLASSES: ReadonlySet<string> = new Set([
  "NotifyIconOverflowWindow",
  "Shell_SecondaryTrayWnd",
  "Shell_TrayWnd",
  "TopLevelWindowForOverflowXamlIsland",
]);

export const isTaskbarClass = (name: string): boolean =>
  TASKBAR_CLASSES.has(name);
