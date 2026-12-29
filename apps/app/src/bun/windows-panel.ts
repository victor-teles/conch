import type { WindowHandle, WindowsDesktop } from "./windows-desktop.ts";

export interface PageWindow {
  readonly ptr: number | null;
  readonly webview: { on(event: "dom-ready", handler: () => void): void };
  activate(): void;
}

const handleOf = ({ ptr }: PageWindow): WindowHandle | null =>
  ptr === null ? null : BigInt(ptr);

// WebView2 starts after its window is activated, so nothing passes the keyboard
// on to the page. By then the person may have moved to another app.
export const focusPageWhenReady = (
  window: PageWindow,
  desktop: Pick<WindowsDesktop, "foreground">
): void => {
  window.webview.on("dom-ready", () => {
    const handle = handleOf(window);
    if (handle !== null && desktop.foreground() === handle) {
      window.activate();
    }
  });
};

interface PanelLook {
  iconPath: string;
  isFixedSize: boolean;
}

export const setUpWindowsPanel = (
  window: PageWindow,
  desktop: Pick<WindowsDesktop, "fixSize" | "foreground" | "setIcon">,
  { iconPath, isFixedSize }: PanelLook
): void => {
  const handle = handleOf(window);
  if (handle !== null) {
    desktop.setIcon(handle, iconPath);
    if (isFixedSize) {
      desktop.fixSize(handle);
    }
  }
  focusPageWhenReady(window, desktop);
};
