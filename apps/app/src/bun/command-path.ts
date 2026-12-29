import path from "node:path";

// Apps launched from Finder get a minimal PATH, so the usual install
// locations come first when resolving and running a configured command.
export const COMMON_BIN_DIRS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  "/usr/bin",
  "/bin",
] as const;

// Windows apps inherit the user's whole PATH, so nothing is added there.
export const searchPath = (
  userPath: string | undefined,
  platform: NodeJS.Platform = process.platform
): string => {
  const isWindows = platform === "win32";
  const { delimiter } = isWindows ? path.win32 : path.posix;
  const dirs = (userPath ?? "").split(delimiter);
  return [...new Set(isWindows ? dirs : [...COMMON_BIN_DIRS, ...dirs])]
    .filter((dir) => dir.length > 0)
    .join(delimiter);
};

export type WhichCommand = (
  command: string,
  options: { PATH: string }
) => string | null;

// Bun.which also tries .exe, .cmd and .bat on Windows, which covers npx.
export const resolveCommand = (
  command: string,
  userPath: string | undefined,
  which: WhichCommand = Bun.which,
  platform: NodeJS.Platform = process.platform
): string | null => {
  const trimmed = command.trim();
  const isWindows = platform === "win32";
  if ((isWindows ? path.win32 : path.posix).isAbsolute(trimmed)) {
    return trimmed;
  }
  if (trimmed.includes("/") || (isWindows && trimmed.includes("\\"))) {
    return null;
  }
  return which(trimmed, { PATH: searchPath(userPath, platform) });
};
