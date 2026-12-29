import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { PinnedStatus, TrayStatus } from "./tray-status.ts";

import {
  EMPTY_TRAY_STATUS,
  TRAY_ACTIONS,
  trayActionOf,
  trayIcon,
  trayLabel,
  trayMenu,
  trayMenuFor,
  trayTitle,
} from "./tray-status.ts";

const NOW = Date.parse("2026-11-19T10:00:00.000Z");
const MINUTE = 60_000;

const pinned = (overrides: Partial<PinnedStatus> = {}): PinnedStatus => ({
  display: "$12.4k",
  failing: false,
  intervalMs: 5 * MINUTE,
  lastAttemptAt: NOW - 2 * MINUTE,
  lastSuccessAt: NOW - 2 * MINUTE,
  watchId: "watch-1",
  widgetId: "w1",
  widgetName: "MRR",
  ...overrides,
});

const status = (overrides: Partial<TrayStatus> = {}): TrayStatus => ({
  ...EMPTY_TRAY_STATUS,
  now: NOW,
  ...overrides,
});

const labels = (menu: ReturnType<typeof trayMenu>) =>
  menu.map((item) => (item.type === "normal" ? item.label : "—"));

describe("trayTitle", () => {
  it("is empty when nothing is pinned", () => {
    expect(trayTitle(status())).toBe("");
  });

  it("shows the compact value while it is fresh", () => {
    expect(trayTitle(status({ pinned: pinned() }))).toBe("$12.4k");
  });

  it("ellipsizes long values to ten characters", () => {
    expect(
      trayTitle(status({ pinned: pinned({ display: "1234567890123" }) }))
    ).toBe("123456789…");
  });

  it("keeps the last value up to three intervals, then shows a dash", () => {
    const fresh = pinned({ failing: true, lastSuccessAt: NOW - 15 * MINUTE });
    expect(trayTitle(status({ pinned: fresh }))).toBe("$12.4k");
    const stale = pinned({ failing: true, lastSuccessAt: NOW - 16 * MINUTE });
    expect(trayTitle(status({ pinned: stale }))).toBe("—");
    expect(
      trayTitle(
        status({ pinned: pinned({ display: null, lastSuccessAt: null }) })
      )
    ).toBe("—");
  });
});

describe("the tray on each system", () => {
  const assetOf = (image: string): Buffer =>
    readFileSync(image.replace("views://", ""));

  it("keeps the template image and the bare value on macOS", () => {
    expect(trayIcon("darwin")).toStrictEqual({
      active: "views://assets/tray-active-template.png",
      idle: "views://assets/tray-template.png",
      size: 18,
      template: true,
    });
    expect(trayLabel(status(), "darwin")).toBe("");
    expect(trayLabel(status({ pinned: pinned() }), "darwin")).toBe("$12.4k");
  });

  it("names the app in the Windows tooltip", () => {
    expect(trayLabel(status(), "win32")).toBe("Conch");
    expect(trayLabel(status({ pinned: pinned() }), "win32")).toBe(
      "Conch · $12.4k"
    );
  });

  it("ships a Windows icon with a frame of the size it asks for", () => {
    const { idle, size, template } = trayIcon("win32");
    const file = assetOf(idle);
    expect(template).toBeFalsy();
    expect([file.readUInt16LE(0), file.readUInt16LE(2)]).toStrictEqual([0, 1]);
    const widths = Array.from({ length: file.readUInt16LE(4) }, (_, index) =>
      file.readUInt8(6 + index * 16)
    );
    expect(widths).toContain(16);
    expect(widths).toContain(size);
  });

  it("keeps an ampersand in a Windows menu readable", () => {
    const menu = trayMenu(status({ pinned: pinned({ widgetName: "R&D" }) }));
    expect(labels(trayMenuFor(menu, "win32"))).toContain("Open R&&D");
    expect(labels(trayMenuFor(menu, "win32"))).toContain("—");
    expect(trayMenuFor(menu, "darwin")).toBe(menu);
  });
});

describe("trayMenu", () => {
  it("is the base menu when nothing is watched", () => {
    expect(labels(trayMenu(status()))).toStrictEqual([
      "Open Launcher",
      "Settings…",
      "Set Up Conch…",
      "—",
      "Quit Conch",
    ]);
  });

  it("leads with the restart item once an update is ready", () => {
    const menu = trayMenu(status(), null, "0.2.0");
    expect(menu[0]).toStrictEqual({
      action: TRAY_ACTIONS.update,
      label: "Restart to Update to 0.2.0",
      type: "normal",
    });
    expect(
      trayActionOf({ data: { action: TRAY_ACTIONS.update } })
    ).toStrictEqual({ kind: "update" });
  });

  it("leads with a disabled line while an agent call runs", () => {
    const menu = trayMenu(
      status({ pinned: pinned() }),
      "Claude Code · asking analytics…"
    );
    expect(menu[0]).toStrictEqual({
      enabled: false,
      label: "Claude Code · asking analytics…",
      type: "normal",
    });
    expect(labels(menu).slice(1, 3)).toStrictEqual([
      "MRR · $12.4k · 2m ago",
      "Open MRR",
    ]);
    expect(
      labels(trayMenu(status(), "Cursor · listing widgets…"))
    ).toStrictEqual([
      "Cursor · listing widgets…",
      "—",
      "Open Launcher",
      "Settings…",
      "Set Up Conch…",
      "—",
      "Quit Conch",
    ]);
  });

  it("lists the pinned KPI, unseen alerts and the watch count", () => {
    const menu = trayMenu(
      status({
        alerts: [
          {
            firedAt: NOW - 4 * MINUTE,
            label: "MRR below $50k",
            watchId: "watch-1",
            widgetId: "w1",
          },
        ],
        pinned: pinned(),
        watching: 4,
      })
    );
    expect(labels(menu)).toStrictEqual([
      "MRR · $12.4k · 2m ago",
      "Open MRR",
      "MRR below $50k · 4m ago",
      "Watching 4 widgets…",
      "—",
      "Open Launcher",
      "Settings…",
      "Set Up Conch…",
      "—",
      "Quit Conch",
    ]);
    expect(menu[0]).toMatchObject({ enabled: false });
    expect(menu[1]).toMatchObject({
      action: TRAY_ACTIONS.openWatched,
      data: { watchId: "watch-1", widgetId: "w1" },
    });
    expect(menu[3]).toMatchObject({ action: TRAY_ACTIONS.watches });
  });

  it("says why the value is stale", () => {
    const failing = pinned({ failing: true, lastAttemptAt: NOW - MINUTE });
    expect(labels(trayMenu(status({ pinned: failing }))).at(0)).toBe(
      "MRR · couldn't refresh · 1m ago"
    );
    expect(
      labels(trayMenu(status({ paused: true, pinned: pinned(), watching: 1 })))
    ).toContain("Watching paused · 1 widget…");
    expect(
      labels(trayMenu(status({ paused: true, pinned: pinned() }))).at(0)
    ).toBe("MRR · watching paused · 2m ago");
    expect(
      labels(
        trayMenu(
          status({
            pinned: pinned({
              display: null,
              lastAttemptAt: null,
              lastSuccessAt: null,
            }),
          })
        )
      ).at(0)
    ).toBe("MRR · waiting for the first run");
  });

  it("shows at most five alerts", () => {
    const alerts = Array.from({ length: 7 }, (_, index) => ({
      firedAt: NOW,
      label: `Alert ${index}`,
      watchId: `watch-${index}`,
      widgetId: `w${index}`,
    }));
    const menu = trayMenu(status({ alerts }));
    expect(
      labels(menu).filter((label) => label.startsWith("Alert"))
    ).toHaveLength(5);
  });
});

describe("trayActionOf", () => {
  it("reads the base actions", () => {
    expect(trayActionOf({ data: { action: TRAY_ACTIONS.open } })).toStrictEqual(
      {
        kind: "open",
      }
    );
    expect(
      trayActionOf({ data: { action: TRAY_ACTIONS.settings } })
    ).toStrictEqual({ kind: "settings" });
    expect(trayActionOf({ data: { action: TRAY_ACTIONS.quit } })).toStrictEqual(
      {
        kind: "quit",
      }
    );
    expect(
      trayActionOf({ data: { action: TRAY_ACTIONS.watches } })
    ).toStrictEqual({ kind: "watches" });
    expect(
      trayActionOf({ data: { action: TRAY_ACTIONS.welcome } })
    ).toStrictEqual({ kind: "welcome" });
  });

  it("validates the watched widget target", () => {
    expect(
      trayActionOf({
        data: {
          action: TRAY_ACTIONS.openWatched,
          data: { watchId: "watch-1", widgetId: "w1" },
        },
      })
    ).toStrictEqual({
      kind: "open-watched",
      watchId: "watch-1",
      widgetId: "w1",
    });
    expect(
      trayActionOf({ data: { action: TRAY_ACTIONS.openWatched, data: {} } })
    ).toBeNull();
    expect(trayActionOf({ data: { action: "other" } })).toBeNull();
    expect(trayActionOf(null)).toBeNull();
  });
});
