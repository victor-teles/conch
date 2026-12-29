import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { retryWhileLocked } from "./fs-utils.ts";

const failure = (code: string): Error =>
  Object.assign(new Error(code), { code });

const failing = (code: string) => vi.fn().mockRejectedValue(failure(code));

describe("retryWhileLocked", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["EACCES", "EBUSY", "EPERM"])(
    "waits out a file that Windows reports as %s",
    async (code) => {
      const run = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(failure(code))
        .mockRejectedValueOnce(failure(code))
        .mockResolvedValue("done");
      const result = retryWhileLocked(run, "win32");
      await vi.runAllTimersAsync();
      await expect(result).resolves.toBe("done");
      expect(run).toHaveBeenCalledTimes(3);
    }
  );

  it("gives up with the last error", async () => {
    const run = failing("EPERM");
    await Promise.all([
      expect(retryWhileLocked(run, "win32")).rejects.toThrow("EPERM"),
      vi.runAllTimersAsync(),
    ]);
    expect(run).toHaveBeenCalledTimes(7);
  });

  it("does not repeat other errors", async () => {
    const run = failing("ENOENT");
    await expect(retryWhileLocked(run, "win32")).rejects.toThrow("ENOENT");
    expect(run).toHaveBeenCalledOnce();
  });

  it("runs once elsewhere", async () => {
    const run = failing("EPERM");
    await expect(retryWhileLocked(run, "darwin")).rejects.toThrow("EPERM");
    expect(run).toHaveBeenCalledOnce();
  });
});
