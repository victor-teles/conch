import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";

const search = (page: Page) =>
  page.getByRole("combobox", { name: "Search commands" });

const addConnection = async (page: Page, name: string) => {
  await search(page).press("Enter");
  await expect(
    page.getByRole("heading", { name: "New Connection" })
  ).toBeVisible();
  await page.getByLabel("Connection name").fill(name);
  await page.getByLabel("Database", { exact: true }).fill("app");
  await page.keyboard.press("Meta+Enter");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(search(page)).toBeVisible();
};

test.describe("connection flow", () => {
  test("adds a connection, makes it active and keeps it across reloads", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText("No databases yet")).toBeVisible();

    await addConnection(page, "fixtures");

    const row = page.getByRole("option", { name: /fixtures/ });
    await expect(row).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("PostgreSQL · localhost/app")).toBeVisible();

    await search(page).press("Enter");
    const chip = page.getByRole("img", { name: "Active connection: fixtures" });
    await expect(chip).toBeVisible();

    await page.reload();
    await expect(chip).toBeVisible();
    await expect(page.getByRole("option", { name: /fixtures/ })).toBeVisible();
  });

  test("fills the form from a pasted connection URL and saves TLS", async ({
    page,
  }) => {
    await page.goto("/");
    await search(page).press("Enter");
    const host = page.getByLabel("Host");
    await expect(host).toBeVisible();

    await host.evaluate((input, text) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", text);
      input.dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData,
        })
      );
    }, "postgres://u:p%40ss@db.example.com:6543/app?sslmode=require");

    await expect(host).toHaveValue("db.example.com");
    await expect(page.getByLabel("Port")).toHaveValue("6543");
    await expect(page.getByLabel("Database", { exact: true })).toHaveValue(
      "app"
    );
    await expect(page.getByLabel("Username")).toHaveValue("u");
    await expect(page.getByLabel("Password")).toHaveValue("p@ss");
    await expect(page.getByLabel("Connection name")).toHaveValue("app");
    await expect(page.getByRole("radio", { name: "Require" })).toHaveAttribute(
      "aria-checked",
      "true"
    );

    await page.keyboard.press("Meta+Enter");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    const savedTls = await page.evaluate(() => {
      const log = (
        globalThis as unknown as {
          __conchIpcLog: { name: string; payload: unknown }[];
        }
      ).__conchIpcLog;
      const save = log.findLast((call) => call.name === "saveConnections");
      const { connections } = save?.payload as {
        connections: { tls?: { mode: string } }[];
      };
      return connections.map((connection) => connection.tls?.mode);
    });
    expect(savedTls).toStrictEqual(["require"]);
  });

  test("saves an SSH tunnel with the connection", async ({ page }) => {
    await page.goto("/");
    await search(page).press("Enter");
    await page.getByLabel("Connection name").fill("staging");
    await page.getByLabel("Database", { exact: true }).fill("app");
    await page.getByRole("button", { name: "SSH tunnel" }).click();
    await page.getByLabel("SSH host", { exact: true }).fill("staging-jump");
    await page.getByLabel("SSH user", { exact: true }).fill("deploy");
    await page.getByRole("button", { name: "Choose…" }).click();
    await expect(page.getByLabel("Identity file", { exact: true })).toHaveValue(
      "/Users/demo/.ssh/id_ed25519"
    );
    await expect(
      page.getByText(
        "Uses your ssh config, agent and known hosts. Conch does not ask for passwords."
      )
    ).toBeVisible();

    await page.keyboard.press("Meta+Enter");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    const savedSsh = await page.evaluate(() => {
      const log = (
        globalThis as unknown as {
          __conchIpcLog: { name: string; payload: unknown }[];
        }
      ).__conchIpcLog;
      const save = log.findLast((call) => call.name === "saveConnections");
      const { connections } = save?.payload as {
        connections: { ssh?: unknown }[];
      };
      return connections.map((connection) => connection.ssh);
    });
    expect(savedSsh).toStrictEqual([
      {
        host: "staging-jump",
        identityFile: "/Users/demo/.ssh/id_ed25519",
        port: null,
        user: "deploy",
      },
    ]);
  });

  test("deletes a connection with the two-step confirmation", async ({
    page,
  }) => {
    await page.goto("/");
    await addConnection(page, "scratch");

    await search(page).press("Meta+k");
    const menu = page.getByRole("menu", { name: "Actions for scratch" });
    await expect(menu).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Filter actions" })
    ).toBeFocused();

    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("menuitem", { name: /Press ↵ again to delete/ })
    ).toBeVisible();
    await page.keyboard.press("Enter");

    await expect(page.getByRole("option", { name: /scratch/ })).toHaveCount(0);
    await expect(page.getByText("No databases yet")).toBeVisible();
  });
});
