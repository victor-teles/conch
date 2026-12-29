import path from "node:path";

export type Environment = Readonly<Record<string, string | undefined>>;

const DEFAULT_SYSTEM_ROOT = String.raw`C:\Windows`;
const DRIVE_OR_SHARE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\/?.])/u;

// `\keys\id` and `C:id` depend on the current drive or folder, although
// path.win32.isAbsolute accepts the first.
export const isAbsoluteFilePath = (
  filePath: string,
  platform: NodeJS.Platform = process.platform
): boolean =>
  platform === "win32"
    ? DRIVE_OR_SHARE.test(filePath)
    : path.posix.isAbsolute(filePath);

// Windows searches the app folder, the current folder and PATH for a bare name,
// so system files are always named in full.
export const windowsSystemFile = (
  relativePath: string,
  env: Environment = process.env
): string => {
  const root = env.SystemRoot ?? "";
  return path.win32.join(
    isAbsoluteFilePath(root, "win32") ? root : DEFAULT_SYSTEM_ROOT,
    "System32",
    relativePath
  );
};
