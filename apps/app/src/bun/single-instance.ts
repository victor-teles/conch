export const LOCK_RETRY_MS = 250;
export const LOCK_WAIT_MS = 5000;
export const RING_POLL_MS = 500;

export interface InstancePort {
  // Never waits. Held until the process ends, even by a crash.
  tryLock(): boolean;
  ring(): void;
  // True once per ring.
  rang(): boolean;
}

export interface SingleInstanceDeps {
  port: InstancePort;
  sleep(ms: number): Promise<void>;
  setInterval(run: () => void, ms: number): unknown;
}

export interface SingleInstance {
  claim(): Promise<boolean>;
  onRing(show: () => void): void;
}

// macOS opens an app once; Windows starts a second copy, which would add a
// second tray icon and fight for the hotkey. It asks the first copy to show
// itself instead. The wait covers a copy that is still closing for an update.
export const createSingleInstance = ({
  port,
  setInterval: every,
  sleep,
}: SingleInstanceDeps): SingleInstance => ({
  claim: async () => {
    if (port.tryLock()) {
      return true;
    }
    port.ring();
    for (let waited = 0; waited < LOCK_WAIT_MS; waited += LOCK_RETRY_MS) {
      await sleep(LOCK_RETRY_MS);
      if (port.tryLock()) {
        port.rang();
        return true;
      }
    }
    return false;
  },
  onRing: (show) => {
    every(() => {
      if (port.rang()) {
        show();
      }
    }, RING_POLL_MS);
  },
});
