import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { emitIpcMessage, mockIpc } from "@/test/ipc-mock";

import { CrashView } from "./crash-view";

describe("crashView", () => {
  const hideLauncher = vi.fn(() => null);
  const revealLog = vi.fn(() => null);

  beforeEach(() => {
    hideLauncher.mockClear();
    revealLog.mockClear();
    mockIpc({ hideLauncher, revealLog });
  });

  it("offers to reload and to find the log", async () => {
    const reload = vi.fn();
    const screen = render(<CrashView reload={reload} />);
    await expect.element(screen.getByRole("alert")).toBeVisible();

    await screen.getByRole("button", { name: "Reload" }).click();
    expect(reload).toHaveBeenCalledOnce();
    await screen.getByRole("button", { name: "Reveal Log" }).click();
    await expect.poll(() => revealLog.mock.calls.length).toBe(1);
  });

  it.each(["launcherDismiss", "launcherToggle"])(
    "hides the panel and starts it again on %s",
    async (message) => {
      const reload = vi.fn();
      render(<CrashView reload={reload} />);
      emitIpcMessage(message);
      await expect.poll(() => reload.mock.calls.length).toBe(1);
      expect(hideLauncher).toHaveBeenCalledOnce();
    }
  );
});
