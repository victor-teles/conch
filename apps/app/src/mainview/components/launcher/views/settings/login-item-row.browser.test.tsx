import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { mockLauncherIpc, renderWithConnections } from "@/test/launcher-ipc";

import { LoginItemRow } from "./login-item-row";

const checkbox = () =>
  page.getByRole("checkbox", { name: "Open Conch at login" });

describe("loginItemRow", () => {
  it("turns opening at login on and reads the status back", async () => {
    const setLoginItem = vi.fn(() => "enabled");
    mockLauncherIpc({ handlers: { setLoginItem } });
    const screen = renderWithConnections(<LoginItemRow />);

    await expect.element(checkbox()).not.toBeChecked();
    await expect
      .element(page.getByText("Keeps your hotkey working after a restart."))
      .toBeVisible();
    expect(screen.container).toMatchSnapshot();
    await checkbox().click();
    await expect.element(checkbox()).toBeChecked();
    expect(setLoginItem).toHaveBeenCalledWith({ enabled: true });
  });

  it("puts the box back and says why when macOS refuses", async () => {
    mockLauncherIpc({
      handlers: {
        setLoginItem: () => {
          throw new Error("Operation not permitted");
        },
      },
    });
    renderWithConnections(<LoginItemRow />);
    await checkbox().click();
    await expect
      .element(page.getByText("Operation not permitted"))
      .toBeVisible();
    await expect.element(checkbox()).not.toBeChecked();
  });

  it("asks for approval in System Settings and opens it", async () => {
    const openLoginItemSettings = vi.fn(() => null);
    mockLauncherIpc({
      handlers: {
        getLoginItem: () => "requires-approval",
        openLoginItemSettings,
      },
    });
    const screen = renderWithConnections(<LoginItemRow />);
    await expect
      .element(
        page.getByText(
          "Allow Conch in System Settings → General → Login Items."
        )
      )
      .toBeVisible();
    await expect.element(checkbox()).toBeChecked();
    expect(screen.container).toMatchSnapshot();
    await page.getByRole("button", { name: "Open Login Items" }).click();
    expect(openLoginItemSettings).toHaveBeenCalledOnce();
  });

  it("is honest about a build that can't open at login", async () => {
    mockLauncherIpc({ handlers: { getLoginItem: () => "unavailable" } });
    renderWithConnections(<LoginItemRow />);
    await expect.element(checkbox()).toBeDisabled();
    await expect
      .element(page.getByText("Not available in this build of Conch."))
      .toBeVisible();
  });

  it("offers a retry when the status can't be read", async () => {
    const read = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("Settings could not be read.");
      })
      .mockReturnValue("disabled");
    mockLauncherIpc({ handlers: { getLoginItem: () => read() } });
    renderWithConnections(<LoginItemRow />);
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("Settings could not be read.");
    await page.getByRole("button", { name: "Retry" }).click();
    await expect.element(checkbox()).toBeVisible();
  });
});
