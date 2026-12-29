import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  renameSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { formatWithOptions } from "node:util";

const MAX_BYTES = 1_000_000;
const URL_PASSWORD = /(:\/\/[^\s:/@]*:)[^\s@]+@/g;
const LEVELS = ["debug", "log", "info", "warn", "error"] as const;

export type LogLevel = (typeof LEVELS)[number];
type ConsoleLike = Record<LogLevel, (...args: unknown[]) => void>;

export interface LogFile {
  path: string;
  write(level: LogLevel, args: readonly unknown[]): void;
}

export interface LogFileOptions {
  dir: string;
  maxBytes?: number;
  now?: () => Date;
}

export const logDirFor = (
  platform: NodeJS.Platform,
  home: string,
  localAppData?: string
): string => {
  if (platform !== "win32") {
    return path.posix.join(home, "Library/Logs/Conch");
  }
  const { join } = path.win32;
  return join(localAppData || join(home, "AppData", "Local"), "Conch", "Logs");
};

const logDir = (): string =>
  logDirFor(process.platform, homedir(), process.env.LOCALAPPDATA);
const logFileIn = (dir: string): string => path.join(dir, "conch.log");

export const logFilePath = (): string => logFileIn(logDir());

const sizeOf = (file: string): number => {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
};

export const logLine = (
  at: Date,
  level: LogLevel,
  args: readonly unknown[]
): string => {
  const text = formatWithOptions({ colors: false, depth: 4 }, ...args);
  return `${at.toISOString()} ${level} ${text.replaceAll(URL_PASSWORD, "$1•••@")}\n`;
};

// Writes are synchronous so the lines before a crash reach the disk. A log that
// cannot be written is given up on: it must never be what breaks the app.
export const createLogFile = ({
  dir,
  maxBytes = MAX_BYTES,
  now = () => new Date(),
}: LogFileOptions): LogFile => {
  const file = logFileIn(dir);
  let size = 0;
  let isUsable = true;
  try {
    mkdirSync(dir, { mode: 0o700, recursive: true });
    appendFileSync(file, "", { mode: 0o600 });
    chmodSync(file, 0o600);
    size = sizeOf(file);
  } catch {
    isUsable = false;
  }
  const rotateFor = (bytes: number): void => {
    if (size > 0 && size + bytes > maxBytes) {
      renameSync(file, path.join(dir, "conch.previous.log"));
      size = 0;
    }
  };
  return {
    path: file,
    write: (level, args) => {
      if (!isUsable) {
        return;
      }
      const line = logLine(now(), level, args);
      const bytes = Buffer.byteLength(line);
      try {
        rotateFor(bytes);
        appendFileSync(file, line, { mode: 0o600 });
        size += bytes;
      } catch {
        isUsable = false;
      }
    },
  };
};

export const mirrorConsole = (target: ConsoleLike, log: LogFile): void => {
  for (const level of LEVELS) {
    const print = target[level].bind(target);
    target[level] = (...args) => {
      print(...args);
      log.write(level, args);
    };
  }
};

type UncaughtEvent = "uncaughtException" | "unhandledRejection";

interface ErrorSource {
  on(event: UncaughtEvent, listener: (error: unknown) => void): unknown;
  removeAllListeners(event: UncaughtEvent): unknown;
}

// Electrobun's own listener quits the app on any uncaught error, hotkey and
// tray included, so it has to go first. Logging it keeps Conch reachable.
export const surviveUncaughtErrors = (source: ErrorSource): void => {
  source.removeAllListeners("uncaughtException");
  source.removeAllListeners("unhandledRejection");
  source.on("uncaughtException", (error) => {
    console.error("[crash] uncaught error", error);
  });
  source.on("unhandledRejection", (error) => {
    console.error("[crash] unhandled rejection", error);
  });
};

export const startLogging = (): void => {
  mirrorConsole(console, createLogFile({ dir: logDir() }));
};
