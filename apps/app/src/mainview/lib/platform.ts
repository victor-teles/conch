export type Platform = "mac" | "windows" | "linux";

const PLATFORMS: readonly Platform[] = ["mac", "windows", "linux"];
const PLATFORM_PARAM = "platform";

// WebView2 names Windows in its user agent, WKWebView names Macintosh.
export const detectPlatform = (userAgent: string): Platform => {
  if (/Windows/i.test(userAgent)) {
    return "windows";
  }
  return /Macintosh|Mac OS/i.test(userAgent) ? "mac" : "linux";
};

interface PlatformSource {
  isDesktopApp: boolean;
  isDev: boolean;
  search: string;
  userAgent: string;
}

// The browser build stands in for the Mac app on every host, so a preview and
// the e2e run look the same everywhere; `?platform=windows` previews another.
export const readPlatform = ({
  isDesktopApp,
  isDev,
  search,
  userAgent,
}: PlatformSource): Platform => {
  if (isDesktopApp) {
    return detectPlatform(userAgent);
  }
  const wanted = isDev ? new URLSearchParams(search).get(PLATFORM_PARAM) : null;
  return PLATFORMS.find((platform) => platform === wanted) ?? "mac";
};

const current: { platform: Platform } = {
  platform:
    typeof navigator === "undefined"
      ? "mac"
      : detectPlatform(navigator.userAgent),
};

export const getPlatform = (): Platform => current.platform;

export const setPlatform = (platform: Platform): void => {
  current.platform = platform;
};

export const isMac = (): boolean => current.platform === "mac";
