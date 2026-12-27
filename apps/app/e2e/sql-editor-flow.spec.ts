import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";

const CONFIRM_ENABLE_MS = 600;

const seedWorkspace = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      "conch-connections",
      JSON.stringify([
        {
          createdAt: "2026-11-01T00:00:00.000Z",
          database: "analytics",
          host: "localhost",
          id: "analytics",
          lastConnectedAt: null,
          name: "analytics",
          password: "",
          pinned: false,
          port: 5432,
          type: "postgresql",
          username: "postgres",
        },
      ])
    );
    localStorage.setItem(
      "conch-active-connection",
      JSON.stringify({ connectionId: "analytics", database: null })
    );
  });

const search = (page: Page) =>
  page.getByRole("combobox", { name: "Search commands" });

const openEditor = async (page: Page) => {
  await seedWorkspace(page);
  await page.goto("/");
  await expect(
    page.getByRole("option", { name: /Switch Connection/ })
  ).toBeVisible();
  await search(page).press("Meta+e");
  const editor = page.getByRole("textbox", { name: "SQL" });
  await expect(editor).toBeFocused();
  return editor;
};

const confirm = async (page: Page) => {
  const sheet = page.getByRole("alertdialog");
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(CONFIRM_ENABLE_MS);
  await page.keyboard.press("Meta+Enter");
  await expect(sheet).toBeHidden();
};

test.describe("sql editor", () => {
  test("runs a script, commits its changes and keeps it in History", async ({
    page,
  }) => {
    await openEditor(page);
    await page.keyboard.insertText(
      "UPDATE orders SET status = 'paid' WHERE id = 2;\nSELECT * FROM orders"
    );
    await page.keyboard.press("Meta+Shift+Enter");
    await expect(page.getByRole("tab", { name: /SELECT/ })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    const bar = page.getByRole("group", { name: "Open transaction" });
    await expect(bar).toContainText("1 statement, 1 row not saved yet");

    await page.keyboard.press("Meta+s");
    await confirm(page);
    await expect(bar).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(search(page)).toBeFocused();

    await search(page).press("Meta+y");
    const typed = page.getByRole("option", { name: /UPDATE orders/ });
    await typed.click();
    await expect(page.getByRole("textbox", { name: "SQL" })).toContainText(
      "UPDATE orders"
    );
  });

  test("asks before it rolls back an open transaction", async ({ page }) => {
    await openEditor(page);
    await page.keyboard.insertText("DELETE FROM orders");
    await page.keyboard.press("Meta+Enter");
    await expect(
      page.getByRole("group", { name: "Open transaction" })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByText("Press Esc again to roll it back and leave.")
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search(page)).toBeFocused();
  });

  test("completes a table and its columns", async ({ page }) => {
    const editor = await openEditor(page);
    await page.keyboard.type("select * from cust");
    await expect(page.getByRole("option", { name: /customers/ })).toBeVisible();
    await page.waitForTimeout(100);
    await page.keyboard.press("Tab");
    await expect(editor).toContainText("from customers");
  });
});
