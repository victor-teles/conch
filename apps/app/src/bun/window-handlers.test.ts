import { describe, expect, it } from "vitest";

import {
  launcherOnlyRefusals,
  welcomeWindowHandlers,
} from "./window-handlers.ts";

const setup = {
  getLoginItem: (_params: Record<string, never>) => "disabled" as const,
  openLoginItemSettings: (_params: Record<string, never>) => {
    // nothing to open in a test
  },
  pauseLauncherHotkey: (_params: { paused: boolean }) => {
    // nothing to pause in a test
  },
  pickCaCertificate: (_params: Record<string, never>) => "/certs/ca.pem",
  pickSshIdentityFile: (_params: Record<string, never>) => "/keys/id_ed25519",
  setLauncherHotkey: ({ accelerator }: { accelerator: string }) => ({
    accelerator,
    ok: true as const,
  }),
  setLoginItem: (_params: { enabled: boolean }) => "enabled" as const,
};

const finished: string[] = [];
const handlers = welcomeWindowHandlers(
  { getConnections: () => ["common"] },
  setup,
  ({ outcome }) => {
    finished.push(outcome);
  }
);

describe("the welcome window's handlers", () => {
  it.each([
    "executeAction",
    "saveAction",
    "prepareAction",
    "setThemeSettings",
    "saveTheme",
    "importTheme",
    "setWriteActionsAllowed",
    "openWelcome",
  ] as const)("refuses %s", (method) => {
    expect(() => handlers[method]({} as never)).toThrow(
      expect.objectContaining({ code: "LAUNCHER_ONLY" })
    );
  });

  it("refuses the app window's own methods", () => {
    expect(() => handlers.saveMiniApp()).toThrow(
      expect.objectContaining({ code: "NOT_THIS_WINDOW" })
    );
    expect(() => handlers.stageMiniAppAction()).toThrow(
      expect.objectContaining({ code: "NOT_THIS_WINDOW" })
    );
  });

  it("keeps the hotkey recorder and the login item", () => {
    expect(
      handlers.setLauncherHotkey({ accelerator: "Control+K" })
    ).toStrictEqual({ accelerator: "Control+K", ok: true });
    expect(handlers.setLoginItem({ enabled: true })).toBe("enabled");
    expect(handlers.getLoginItem({})).toBe("disabled");
  });

  it("keeps the connection form's file pickers and the common handlers", () => {
    expect(handlers.pickCaCertificate({})).toBe("/certs/ca.pem");
    expect(handlers.pickSshIdentityFile({})).toBe("/keys/id_ed25519");
    expect(handlers.getConnections()).toStrictEqual(["common"]);
  });

  it("finishes onboarding", async () => {
    await handlers.finishOnboarding({ outcome: "skipped", tryView: null });
    expect(finished).toStrictEqual(["skipped"]);
  });
});

describe("launcher-only refusals", () => {
  it.each([
    "setLauncherHotkey",
    "pauseLauncherHotkey",
    "getLoginItem",
    "setLoginItem",
    "openLoginItemSettings",
  ] as const)("refuse %s in boards and app windows", (method) => {
    expect(() => launcherOnlyRefusals()[method]({} as never)).toThrow(
      expect.objectContaining({ code: "LAUNCHER_ONLY" })
    );
  });

  it("refuse opening the welcome window and the file pickers elsewhere", () => {
    const refusals = launcherOnlyRefusals();
    expect(() => refusals.openWelcome({} as never)).toThrow(
      expect.objectContaining({ code: "LAUNCHER_ONLY" })
    );
    expect(() => refusals.pickCaCertificate({} as never)).toThrow(
      expect.objectContaining({ code: "LAUNCHER_ONLY" })
    );
  });
});
