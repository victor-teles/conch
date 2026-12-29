import { describe, expect, it, vi } from "vitest";

import {
  createSingleInstance,
  LOCK_RETRY_MS,
  LOCK_WAIT_MS,
} from "./single-instance.ts";

const setup = (lockAfter: number) => {
  let tries = 0;
  let isRung = false;
  let tick: (() => void) | null = null;
  const port = {
    rang: vi.fn(() => {
      const was = isRung;
      isRung = false;
      return was;
    }),
    ring: vi.fn(() => {
      isRung = true;
    }),
    tryLock: vi.fn(() => {
      tries += 1;
      return tries > lockAfter;
    }),
  };
  const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue();
  const instance = createSingleInstance({
    port,
    setInterval: (run) => {
      tick = run;
    },
    sleep,
  });
  return { instance, port, sleep, tick: () => tick?.() };
};

describe("createSingleInstance", () => {
  it("starts at once when no other copy runs", async () => {
    const { instance, port, sleep } = setup(0);
    await expect(instance.claim()).resolves.toBeTruthy();
    expect(port.ring).not.toHaveBeenCalled();
    expect(sleep).not.toHaveBeenCalled();
  });

  it("asks the running copy to show itself and gives up", async () => {
    const { instance, port, sleep } = setup(Number.POSITIVE_INFINITY);
    await expect(instance.claim()).resolves.toBeFalsy();
    expect(port.ring).toHaveBeenCalledOnce();
    expect(sleep).toHaveBeenCalledTimes(LOCK_WAIT_MS / LOCK_RETRY_MS);
  });

  it("takes over from a copy that was closing, with no ring left over", async () => {
    const { instance, port } = setup(3);
    await expect(instance.claim()).resolves.toBeTruthy();
    expect(port.rang()).toBeFalsy();
  });

  it("shows the launcher once per ring", () => {
    const { instance, port, tick } = setup(0);
    const show = vi.fn();
    instance.onRing(show);
    tick();
    expect(show).not.toHaveBeenCalled();
    port.ring();
    tick();
    tick();
    expect(show).toHaveBeenCalledOnce();
  });
});
