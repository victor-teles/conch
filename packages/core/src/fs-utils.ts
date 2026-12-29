import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const fileLocks = new Map<string, Promise<unknown>>();

const awaitQuietly = async (p: Promise<unknown> | undefined): Promise<void> => {
  if (!p) {
    return;
  }
  try {
    await p;
  } catch {
    // the previous holder reports its own failure
  }
};

export function withFileLock<T>(
  filePath: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = fileLocks.get(filePath);
  const work = async (): Promise<T> => {
    await awaitQuietly(prev);
    try {
      return await fn();
    } finally {
      if (fileLocks.get(filePath) === slot) {
        fileLocks.delete(filePath);
      }
    }
  };
  const slot: Promise<T> = work();
  fileLocks.set(filePath, slot);
  return slot;
}

export async function ensureParentDir(filePath: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

const LOCKED_CODES: ReadonlySet<string> = new Set(["EACCES", "EBUSY", "EPERM"]);
const RETRY_DELAYS_MS = [10, 25, 50, 100, 200, 400];

// On Windows an antivirus or indexer that has just opened a file blocks a
// rename over it, or a read, for a moment.
export async function retryWhileLocked<T>(
  run: () => Promise<T>,
  platform: NodeJS.Platform = process.platform
): Promise<T> {
  const delays = platform === "win32" ? RETRY_DELAYS_MS : [];
  for (const ms of delays) {
    try {
      return await run();
    } catch (error) {
      if (!LOCKED_CODES.has((error as NodeJS.ErrnoException).code ?? "")) {
        throw error;
      }
      await delay(ms);
    }
  }
  return run();
}

export async function atomicWrite(
  filePath: string,
  data: string | Uint8Array
): Promise<void> {
  const tmp = `${filePath}.tmp`;
  await fs.writeFile(tmp, data);
  await retryWhileLocked(() => fs.rename(tmp, filePath));
}

export async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function unlinkIfExists(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}
