import { afterEach, describe, expect, it, vi } from "vitest";

import type { HotkeyCombo } from "./hotkey-combo.ts";
import type { MonitorHotkey, SystemHotkey } from "./launcher-hotkey.ts";

import {
  createLauncherHotkey,
  HOTKEY_PAUSE_MS,
  registerLauncherHotkey,
} from "./launcher-hotkey.ts";
import { platformWords } from "./platform-words.ts";

const systemThat = (accepts: boolean): SystemHotkey => ({
  register: vi.fn().mockReturnValue(accepts),
  replace: vi.fn().mockReturnValue(accepts),
  unregister: vi.fn(),
});

const monitorThat = (accepts: boolean): MonitorHotkey => ({
  register: vi.fn().mockReturnValue(accepts),
  unregister: vi.fn().mockReturnValue(true),
});

const ACCELERATOR = "Option+Shift+Space";
const NEXT = "Control+Option+K";

describe("registerLauncherHotkey", () => {
  it("prefers the system hot key and leaves the monitor alone", () => {
    const onPress = vi.fn();
    const system = systemThat(true);
    const monitor = monitorThat(true);

    expect(
      registerLauncherHotkey({
        accelerator: ACCELERATOR,
        monitor,
        onPress,
        system,
      })
    ).toBe("system");
    expect(system.register).toHaveBeenCalledExactlyOnceWith(
      { keyCode: 49, modifiers: 0x8_00 + 0x2_00 },
      onPress
    );
    expect(monitor.register).not.toHaveBeenCalled();
  });

  it("falls back to the monitor when the system refuses the key", () => {
    const onPress = vi.fn();
    const monitor = monitorThat(true);

    expect(
      registerLauncherHotkey({
        accelerator: ACCELERATOR,
        monitor,
        onPress,
        system: systemThat(false),
      })
    ).toBe("monitor");
    expect(monitor.register).toHaveBeenCalledExactlyOnceWith(
      ACCELERATOR,
      onPress
    );
  });

  it("uses the monitor when the native helper is missing", () => {
    expect(
      registerLauncherHotkey({
        accelerator: ACCELERATOR,
        monitor: monitorThat(true),
        onPress: vi.fn(),
        system: null,
      })
    ).toBe("monitor");
  });

  it("hands a key it cannot parse to the monitor", () => {
    const system = systemThat(true);

    expect(
      registerLauncherHotkey({
        accelerator: "Option+Shift+§",
        monitor: monitorThat(true),
        onPress: vi.fn(),
        system,
      })
    ).toBe("monitor");
    expect(system.register).not.toHaveBeenCalled();
  });

  it("reports failure when nothing takes the key", () => {
    expect(
      registerLauncherHotkey({
        accelerator: ACCELERATOR,
        monitor: monitorThat(false),
        onPress: vi.fn(),
        system: systemThat(false),
      })
    ).toBe("failed");
  });
});

// Holds what is registered right now, the way Carbon and the monitor would.
const chord = ({ keyCode, modifiers }: HotkeyCombo) =>
  `${keyCode}:${modifiers}`;

// `systemRefuses` lists Carbon chords as "keyCode:modifiers".
const fakeOs = ({
  systemRefuses = [] as string[],
  monitorRefuses = [] as string[],
} = {}) => {
  const held = { monitor: new Set<string>(), system: null as string | null };
  const refusedChords = new Set(systemRefuses);
  const system: SystemHotkey = {
    register: (combo) => {
      held.system = null;
      if (refusedChords.has(chord(combo))) {
        return false;
      }
      held.system = chord(combo);
      return true;
    },
    replace: (combo) => {
      if (refusedChords.has(chord(combo))) {
        return false;
      }
      held.system = chord(combo);
      return true;
    },
    unregister: () => {
      held.system = null;
    },
  };
  const monitor: MonitorHotkey = {
    register: (accelerator) => {
      if (monitorRefuses.includes(accelerator)) {
        return false;
      }
      held.monitor.add(accelerator);
      return true;
    },
    unregister: (accelerator) => held.monitor.delete(accelerator),
  };
  const count = () => held.monitor.size + (held.system ? 1 : 0);
  return { count, held, monitor, system };
};

// Carbon key codes: K 40, J 38, Space 49; ⌃⌥ = 0x1800, ⌥⇧ = 0x0a00.
const K_CHORD = "40:6144";
const SPACE_CHORD = "49:2560";

describe("createLauncherHotkey", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const started = (os: ReturnType<typeof fakeOs>) => {
    const hotkey = createLauncherHotkey({
      accelerator: ACCELERATOR,
      monitor: os.monitor,
      onPress: vi.fn(),
      system: os.system,
    });
    hotkey.start();
    return hotkey;
  };

  it("swaps one system key for another", () => {
    const os = fakeOs();
    const hotkey = started(os);
    expect(hotkey.change(NEXT)).toStrictEqual({
      ok: true,
      registration: "system",
    });
    expect(os.held.system).toBe(K_CHORD);
    expect(os.count()).toBe(1);
    expect(hotkey.current()).toStrictEqual({
      accelerator: NEXT,
      registration: "system",
    });
  });

  it("moves to the monitor when the system refuses, then releases the old system key", () => {
    const os = fakeOs({ systemRefuses: [K_CHORD] });
    const hotkey = started(os);
    expect(hotkey.change(NEXT)).toStrictEqual({
      ok: true,
      registration: "monitor",
    });
    expect(os.held.system).toBeNull();
    expect([...os.held.monitor]).toStrictEqual([NEXT]);
  });

  it("keeps the old key when both refuse", () => {
    const os = fakeOs({ monitorRefuses: [NEXT], systemRefuses: [K_CHORD] });
    const hotkey = started(os);
    expect(hotkey.change(NEXT)).toStrictEqual({
      message: platformWords().hotkeyRefused,
      ok: false,
    });
    expect(os.held.system).toBe(SPACE_CHORD);
    expect(hotkey.current().accelerator).toBe(ACCELERATOR);
  });

  it("goes back from the monitor to a system key and drops the monitor", () => {
    const os = fakeOs({ systemRefuses: [K_CHORD] });
    const hotkey = started(os);
    hotkey.change(NEXT);
    expect(hotkey.change("Control+Option+J")).toMatchObject({
      registration: "system",
    });
    expect(os.held.monitor.size).toBe(0);
    expect(os.count()).toBe(1);
  });

  it("treats another spelling of the same chord as no change", () => {
    const os = fakeOs();
    const hotkey = started(os);
    const replace = vi.spyOn(os.system, "replace");
    expect(hotkey.change("Alt+Shift+Space")).toMatchObject({ ok: true });
    expect(replace).not.toHaveBeenCalled();
    expect(os.held.system).toBe(SPACE_CHORD);
  });

  it("always holds exactly one hotkey across any run of changes", () => {
    const os = fakeOs({
      monitorRefuses: ["Control+Option+Z"],
      systemRefuses: [K_CHORD, "6:6144"],
    });
    const hotkey = started(os);
    const sequence = [
      NEXT,
      "Control+Option+J",
      "Control+Option+Z",
      NEXT,
      "Command+Shift+L",
      ACCELERATOR,
      "Control+Option+Z",
    ];
    for (const accelerator of sequence) {
      hotkey.change(accelerator);
      expect(os.count()).toBe(1);
    }
  });

  it("lets go of the key while paused and takes it back on resume", () => {
    const os = fakeOs();
    const hotkey = started(os);
    hotkey.pause(true);
    expect(os.count()).toBe(0);
    hotkey.pause(true);
    hotkey.pause(false);
    expect(os.held.system).toBe(SPACE_CHORD);
    hotkey.pause(false);
    expect(os.count()).toBe(1);
  });

  it("resumes on its own after 30 seconds", () => {
    vi.useFakeTimers();
    const os = fakeOs();
    const hotkey = started(os);
    hotkey.pause(true);
    vi.advanceTimersByTime(HOTKEY_PAUSE_MS - 1);
    expect(os.count()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(os.held.system).toBe(SPACE_CHORD);
  });

  it("resumes the old key before changing during a pause", () => {
    vi.useFakeTimers();
    const os = fakeOs({ monitorRefuses: [NEXT], systemRefuses: [K_CHORD] });
    const hotkey = started(os);
    hotkey.pause(true);
    expect(hotkey.change(NEXT)).toMatchObject({ ok: false });
    expect(os.held.system).toBe(SPACE_CHORD);
    vi.advanceTimersByTime(HOTKEY_PAUSE_MS);
    expect(os.count()).toBe(1);
  });

  it("re-registers the monitor key once Accessibility is granted", () => {
    const os = fakeOs({ systemRefuses: [SPACE_CHORD] });
    const hotkey = started(os);
    const register = vi.spyOn(os.monitor, "register");
    hotkey.reregisterMonitor();
    expect(register).toHaveBeenCalledWith(ACCELERATOR, expect.any(Function));
    expect([...os.held.monitor]).toStrictEqual([ACCELERATOR]);
  });
});
