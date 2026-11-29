import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";

const STAMP = "2026-11-21T10:00:00.000Z";

const savedApp = {
  actions: [],
  createdAt: STAMP,
  description: "Failed charges from the last week.",
  emoji: "💳",
  id: "app-charges",
  inputOptions: {},
  inputs: [],
  lastOpenedAt: null,
  layout: {
    elements: {
      charges: {
        children: [],
        props: {
          data: { $state: "/sources/charges" },
          rowActions: [],
          size: "l",
          spec: {
            formats: {},
            title: "Failed charges",
            version: 2,
            view: { kind: "table" },
          },
          view: "table",
        },
        type: "Card",
      },
      main: {
        children: ["title", "charges"],
        props: { direction: "vertical", gap: "m" },
        type: "Stack",
      },
      title: { children: [], props: { text: "Charges" }, type: "Heading" },
    },
    root: "main",
  },
  name: "Charges",
  prompt: "charges",
  refresh: "off",
  refreshAfter: {},
  sources: {
    charges: {
      connectionId: "analytics",
      database: null,
      dialect: "postgresql",
      kind: "sql",
      sqlTemplate: "SELECT id AS charge_id, amount FROM charges",
    },
  },
  updatedAt: STAMP,
  values: {},
  version: 1,
};

const seed = async (page: Page) => {
  await page.addInitScript((app) => {
    if (sessionStorage.getItem("seeded")) {
      return;
    }
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem(
      "conch-connections",
      JSON.stringify([
        {
          createdAt: "2026-11-19T09:00:00.000Z",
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
    localStorage.setItem(
      "conch-ai-settings",
      JSON.stringify({
        baseUrl: null,
        hasKey: true,
        keyHint: "abcd",
        model: null,
        provider: "anthropic",
      })
    );
    localStorage.setItem("conch-experimental", "false");
    localStorage.setItem("conch-mini-apps", JSON.stringify([app]));
    localStorage.setItem("conch-http-endpoints", "[]");
  }, savedApp);
};

test.describe("experimental switch", () => {
  test("off hides app, action and source authoring but keeps a saved app", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/");
    const search = page.getByRole("combobox", { name: "Search commands" });
    const appRow = page.getByRole("option", { name: /Charges Failed charges/ });
    await expect(appRow).toBeVisible();

    await search.fill("refund desk");
    await expect(
      page.getByRole("option", { name: /Ask analytics/ })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: /Build an app/ })
    ).toHaveCount(0);

    await search.fill("New App");
    await expect(
      page.getByRole("option", { name: /Ask analytics/ })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: /Describe a small tool/ })
    ).toHaveCount(0);
    await search.fill("source");
    await expect(
      page.getByRole("option", { name: /New Widget from a Source/ })
    ).toHaveCount(0);

    await search.press("Meta+Comma");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    const toggle = page.getByRole("checkbox", {
      name: "Apps, write actions and sources",
    });
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole("region", { name: "Actions" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Sources" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await search.fill("Charges");
    await expect(appRow).toBeVisible();
    const opened = page.context().waitForEvent("page");
    await appRow.hover();
    await expect(appRow).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    const app = await opened;
    await app.waitForLoadState();
    expect(new URL(app.url()).hash).toMatch(/^#\/app\/app-charges/u);
    await expect(
      app.getByRole("heading", { exact: true, name: "Charges" })
    ).toBeVisible();
  });

  test("turning it on in Settings brings Build an app back", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/");
    const search = page.getByRole("combobox", { name: "Search commands" });
    await search.press("Meta+Comma");
    await page
      .getByRole("checkbox", { name: "Apps, write actions and sources" })
      .click();
    await expect(page.getByRole("region", { name: "Sources" })).toBeVisible();
    await page.keyboard.press("Escape");

    await search.fill("refund desk");
    await expect(
      page.getByRole("option", { name: /Build an app/ })
    ).toBeVisible();
  });
});
