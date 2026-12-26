import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";

interface IpcCall {
  name: string;
  payload: Record<string, unknown>;
}

const ipcCalls = (page: Page, name: string) =>
  page.evaluate(
    (wanted) =>
      (
        globalThis as unknown as { __conchIpcLog: IpcCall[] }
      ).__conchIpcLog.filter((call) => call.name === wanted),
    name
  );

const pasteInto = (page: Page, label: string, text: string) =>
  page.getByLabel(label).evaluate((input, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", value);
    input.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      })
    );
  }, text);

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name });

const throughHotkey = async (page: Page) => {
  await page.goto("/#/welcome/main");
  await expect(heading(page, "Welcome to Conch")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(heading(page, "Your hotkey")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(heading(page, "Connect your database")).toBeFocused();
};

test.describe("onboarding flow", () => {
  test("pastes a Postgres URL, skips AI and stages a suggestion in the launcher", async ({
    page,
  }) => {
    await throughHotkey(page);

    await pasteInto(
      page,
      "Connection URL",
      "postgres://app:secret@db.internal:5432/shop"
    );
    await expect(page.getByLabel("Host")).toHaveValue("db.internal");
    await page.getByLabel("Connection name").fill("Shop");
    await page.getByLabel("Connection name").press("Enter");
    await expect(page.getByText(/Connected to Shop · \d+ ms/)).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(heading(page, "Choose how Conch writes SQL")).toBeFocused();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(heading(page, "You’re all set")).toBeFocused();

    const rows = page
      .getByRole("list", { name: "Try first" })
      .getByRole("button");
    await expect(rows).toHaveCount(2);
    await rows.first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.press("Enter");

    const search = page.getByRole("combobox", { name: "Search commands" });
    await expect(search).toHaveValue("#events");
    const [finish] = await ipcCalls(page, "finishOnboarding");
    expect(finish?.payload).toMatchObject({
      outcome: "skipped",
      tryView: { kind: "ask-draft", prompt: "#events" },
    });
    expect(await ipcCalls(page, "runSql")).toHaveLength(0);
  });

  test("adds the sample database and opens the launcher at its root", async ({
    page,
  }) => {
    await throughHotkey(page);

    await page
      .getByRole("button", { name: "Try the sample database instead" })
      .click();
    await expect(
      page.getByText(/Connected to Sample Store · \d+ ms/)
    ).toBeVisible();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(heading(page, "You’re all set")).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("combobox", { name: "Search commands" })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: /^Sample Store/ })
    ).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: /^Try asking/ })
        .getByRole("option", { name: /Orders by status/ })
    ).toBeVisible();
    const [finish] = await ipcCalls(page, "finishOnboarding");
    expect(finish?.payload).toStrictEqual({
      outcome: "skipped",
      tryView: "root",
    });
  });

  test("records a new hotkey, opens at login, and the launcher answers to it", async ({
    page,
  }) => {
    await page.goto("/#/welcome/main");
    await expect(heading(page, "Welcome to Conch")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(heading(page, "Your hotkey")).toBeFocused();

    await page.getByRole("button", { name: /^Hotkey ⌥ ⇧ Space/ }).click();
    await expect(page.getByText("Press the keys you want")).toBeVisible();
    await page.keyboard.press("Control+Alt+KeyK");
    await expect(page.getByLabel("⌃ ⌥ K", { exact: true })).toBeVisible();

    const pauses = await ipcCalls(page, "pauseLauncherHotkey");
    expect(pauses.map((call) => call.payload.paused)).toStrictEqual([
      true,
      false,
    ]);
    const [change] = await ipcCalls(page, "setLauncherHotkey");
    expect(change?.payload).toStrictEqual({ accelerator: "Control+Option+K" });

    await heading(page, "Your hotkey").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Skip for now" }).click();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(heading(page, "You’re all set")).toBeFocused();
    await expect(page.getByLabel("⌃ ⌥ K", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Open Conch at login" })
    ).toBeChecked();
    await page.keyboard.press("Enter");

    const search = page.getByRole("combobox", { name: "Search commands" });
    await expect(search).toBeVisible();
    const [login] = await ipcCalls(page, "setLoginItem");
    expect(login?.payload).toStrictEqual({ enabled: true });

    await page.keyboard.press("Control+Alt+KeyK");
    await expect
      .poll(async () => (await ipcCalls(page, "hideLauncher")).length)
      .toBe(1);
  });
});
