import type { ConnectionParams } from "@conch/core";

import { DuckDBInstance } from "@duckdb/node-api";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DuckdbDriver } from "./driver.ts";

// Detaching releases the file, which closing an instance does not.
const createDatabaseFile = async (file: string): Promise<void> => {
  const instance = await DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  await conn.run(`ATTACH '${file.replaceAll("'", "''")}' AS shop`);
  await conn.run("CREATE TABLE shop.orders (id INTEGER)");
  await conn.run("DETACH shop");
  conn.disconnect();
};

describe("duckdbDriver with a real file", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "conch-duckdb-reopen-"));
  });

  afterAll(async () => {
    // Windows keeps the database file locked until this process ends.
    await rm(dir, { force: true, recursive: true }).catch(() => null);
  });

  it("connects right after a test and again after closing", async () => {
    const database = join(dir, "shop.duckdb");
    const params = { database, type: "duckdb" } as ConnectionParams;
    const driver = new DuckdbDriver();
    await createDatabaseFile(database);

    await expect(driver.testConnection(params)).resolves.toMatchObject({
      success: true,
    });
    const first = await driver.connect("c1", params);
    await first.close();
    const second = await driver.connect("c1", params);
    await expect(second.fetchSchema("main")).resolves.toMatchObject({
      schemas: [{ name: "main", tables: [{ name: "orders" }] }],
    });
    await second.close();
  });
});
