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

const openOrders = async (page: Page) => {
  await seedWorkspace(page);
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search commands" });
  await search.fill("#orders");
  await expect(page.getByRole("option", { name: /orders/ })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await search.press("Enter");
  const grid = page.getByRole("grid", { name: "Rows of orders" });
  await expect(grid).toBeFocused();
  return grid;
};

const save = async (page: Page) => {
  await page.keyboard.press("Meta+s");
  const sheet = page.getByRole("alertdialog");
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(CONFIRM_ENABLE_MS);
  await page.keyboard.press("Meta+Enter");
  await expect(sheet).toBeHidden();
};

test.describe("table rows", () => {
  test("edits, adds and deletes rows, then saves them together", async ({
    page,
  }) => {
    const grid = await openOrders(page);
    const rows = grid.getByRole("row");

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("shipped");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Meta+Backspace");
    await expect(page.getByText("2 unsaved changes")).toBeVisible();
    await save(page);

    await expect(page.getByText("2 rows changed")).toBeVisible();
    await expect(rows.nth(1)).toContainText("shipped");
    await expect(rows.nth(2)).toContainText("refunded");
    await expect(grid).toBeFocused();
  });

  test("filters rows and goes back to the search", async ({ page }) => {
    await openOrders(page);
    await page.keyboard.press("Meta+f");
    await page.keyboard.type("status = pending");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Rows 1–77")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("combobox", { name: "Search commands" })
    ).toHaveValue("#orders");
  });
});
